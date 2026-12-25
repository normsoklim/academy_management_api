import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, IsNull, Not, Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';

import { Payment } from './entities/payment.entity.js';
import { PaymentStatusHistory } from './entities/payment-status-history.entity.js';
import { PaymentRefund } from './entities/payment-refund.entity.js';

import { Enrollment } from '../enrollments/entities/enrollment.entity.js';
import { EnrollmentStatus } from '../enrollments/enums/enrollment-status.enum.js';
import { Student } from '../students/entities/student.entity.js';
import { Invoice } from '../invoices/entities/invoice.entity.js';
import { InvoiceStatus } from '../invoices/enums/invoice-status.enum.js';
import { InvoicesService } from '../invoices/invoices.service.js';
import { PaymentReceipt } from '../receipts/entities/payment-receipt.entity.js';
import { StudentMembership } from '../memberships/entities/student-membership.entity.js';
import { MembershipStatus } from '../memberships/enums/membership-status.enum.js';
import { MembershipsService } from '../memberships/memberships.service.js';
import { Subscription } from '../subscriptions/entities/subscription.entity.js';
import { SubscriptionBillingCycle } from '../subscriptions/entities/subscription-billing-cycle.entity.js';
import { SubscriptionStatus } from '../subscriptions/enums/subscription-status.enum.js';
import { SubscriptionsService } from '../subscriptions/subscriptions.service.js';
import { PromotionUsageService } from '../promotions/services/promotion-usage.service.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { DataScopeService } from '../permissions/data-scope.service.js';
import { DataScope } from '../permissions/enums/data-scope.enum.js';
import { getAcademyToday } from '../batches/utils/academy-date.util.js';
import type { AuditRequestInfo } from '../../common/request-info.js';
import { EnrollmentStatusHistory } from '../enrollments/entities/enrollment-status-history.entity.js';

import { CreatePaymentDto } from './dto/create-payment.dto.js';
import { QueryPaymentDto } from './dto/query-payment.dto.js';

import { PaymentStatus } from './enums/payment-status.enum.js';
import { PaymentMethod } from './enums/payment-method.enum.js';
import { PaymentProvider } from './enums/payment-provider.enum.js';

/** PostgreSQL error code for a unique-constraint violation. */
const UNIQUE_VIOLATION = '23505';

const AUDIT_ENTITY_TYPE = 'PAYMENT';

/** Statuses that reserve part of the outstanding balance. */
const RESERVED_PAYMENT_STATUSES = [
  PaymentStatus.PENDING,
  PaymentStatus.PROCESSING,
];

/** Statuses that count as money actually received. */
const SUCCEEDED_PAYMENT_STATUSES = [PaymentStatus.SUCCEEDED];

/** Statuses that reserve a seat in the available-balance calculation. */
const COMMITTED_PAYMENT_STATUSES = [
  PaymentStatus.PENDING,
  PaymentStatus.PROCESSING,
  PaymentStatus.SUCCEEDED,
];

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === UNIQUE_VIOLATION
  );
}

@Injectable()
export class PaymentsService {
  constructor(
    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>,

    @InjectRepository(Enrollment)
    private readonly enrollmentRepository: Repository<Enrollment>,

    @InjectRepository(PaymentStatusHistory)
    private readonly historyRepository: Repository<PaymentStatusHistory>,

    private readonly dataSource: DataSource,
    private readonly auditLogsService: AuditLogsService,
    private readonly dataScopeService: DataScopeService,
    private readonly configService: ConfigService,

    @InjectQueue('payment-verification')
    private readonly paymentQueue: Queue,

    private readonly invoicesService: InvoicesService,
    private readonly membershipsService: MembershipsService,
    private readonly subscriptionsService: SubscriptionsService,
    private readonly promotionUsageService: PromotionUsageService,
  ) {}

  private toCents(value: string): bigint {
    const [whole, fraction = ''] = value.split('.');
    return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
  }

  private fromCents(value: bigint): string {
    const whole = value / 100n;
    const fraction = String(value % 100n).padStart(2, '0');

    return `${whole}.${fraction}`;
  }

  /**
   * Applies a reserved promotion usage after a verified successful payment.
   *
   * The payment provider never controls usage directly; this is the only place
   * a RESERVED row may move to APPLIED. If the reservation was already released
   * (late success callback after cancellation/expiry), the usage is left
   * RELEASED and a reconciliation/manual-review audit event is recorded instead
   * of silently reviving it.
   */
  private async applyPromotionUsageForEnrollment(
    manager: EntityManager,
    enrollmentId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<void> {
    const result = await this.promotionUsageService.apply(manager, enrollmentId);

    if (result.requiresReconciliation) {
      await this.auditLogsService.record(
        {
          actorUserId: null,
          action: 'PROMOTION_USAGE_LATE_PAYMENT_REVIEW',
          entityType: 'PROMOTION_USAGE',
          entityId: enrollmentId,
          description:
            'A successful payment arrived after the promotion reservation was released; the usage remains RELEASED and requires reconciliation/manual review.',
          metadata: {
            enrollmentId,
            usageStatus: result.status,
          },
          ...requestInfo,
        },
        manager,
      );
    }
  }

  /**
   * Requests the next value from a PostgreSQL sequence. Sequences are
   * concurrency-safe and never reuse a number, unlike `COUNT(*) + 1`.
   */
  private async generateNumber(
    manager: EntityManager,
    sequenceName: 'payment_number_seq',
    prefix: 'PAY',
  ): Promise<string> {
    // sequenceName is a fixed internal allowlist, not user input.
    const result: Array<{ sequence: string }> = await manager.query(
      `SELECT nextval('${sequenceName}') AS sequence`,
    );

    const sequence = Number(result[0]?.sequence);

    if (!Number.isInteger(sequence) || sequence <= 0) {
      throw new Error('Failed to generate a payment number.');
    }

    // The year is the academy year, not the server's UTC year.
    const year = getAcademyToday().slice(0, 4);

    return `${prefix}-${year}-${String(sequence).padStart(6, '0')}`;
  }

  /**
   * Generates the one receipt for a succeeded payment, inside the same
   * transaction as the status change. If a receipt already exists for the
   * payment (for example on a retried verification or webhook), it is reused.
   */
  private async ensureReceipt(
    manager: EntityManager,
    payment: Payment,
    studentId: string,
    actorUserId: string | null,
    requestInfo: AuditRequestInfo = {},
  ): Promise<PaymentReceipt> {
    const receiptRepo = manager.getRepository(PaymentReceipt);

    const existingReceipt = await receiptRepo.findOne({
      where: { paymentId: payment.id },
    });

    if (existingReceipt) {
      return existingReceipt;
    }

    const student = await manager.getRepository(Student).findOne({
      where: { id: studentId },
    });

    if (!student) {
      throw new NotFoundException('Student not found.');
    }

    const sequenceResult: Array<{ sequence: string }> =
      await manager.query(
        `SELECT nextval('receipt_number_seq') AS sequence`,
      );

    const sequence = Number(sequenceResult[0]?.sequence);

    if (!Number.isInteger(sequence) || sequence <= 0) {
      throw new Error('Failed to generate a receipt number.');
    }

    const year = getAcademyToday().slice(0, 4);
    const receiptNumber = `RCT-${year}-${String(sequence).padStart(6, '0')}`;
    const payerName = [student.firstName, student.lastName]
      .filter(Boolean)
      .join(' ');

    const receipt = receiptRepo.create({
      receiptNumber,
      paymentId: payment.id,
      payerName,
      amount: payment.amount,
      currency: payment.currency,
      paymentMethod: payment.method,
      transactionReference: payment.transactionReference ?? null,
      issuedAt: new Date(),
      pdfUrl: null,
      voidedAt: null,
      voidReason: null,
    });

    const saved = await receiptRepo.save(receipt);

    await this.auditLogsService.record(
      {
        actorUserId,
        action: 'receipt.generated',
        entityType: 'RECEIPT',
        entityId: saved.id,
        description: `Receipt ${saved.receiptNumber} generated for payment ${payment.paymentNumber}.`,
        newValues: {
          receiptNumber: saved.receiptNumber,
          paymentId: saved.paymentId,
          amount: saved.amount,
          currency: saved.currency,
          paymentMethod: saved.paymentMethod,
        },
        metadata: {
          paymentNumber: payment.paymentNumber,
          invoiceId: payment.invoiceId ?? null,
        },
        ...requestInfo,
      },
      manager,
    );

    return saved;
  }

  /**
   * Aggregates the financial position of one invoice from actual payments and
   * refunds. Legacy payments without an invoice_id are excluded because they
   * are not tied to this invoice.
   */
  private async getInvoiceFinancialTotals(
    manager: EntityManager,
    invoiceId: string,
  ) {
    const paymentResult: Array<{
      successful_payments: string;
      reserved_payments: string;
      committed_payments: string;
    }> = await manager.query(
      `
        SELECT
          COALESCE(SUM(amount) FILTER (WHERE status = 'succeeded'), 0)::text AS successful_payments,
          COALESCE(SUM(amount) FILTER (WHERE status IN ('pending', 'processing')), 0)::text AS reserved_payments,
          COALESCE(SUM(amount) FILTER (WHERE status IN ('pending', 'processing', 'succeeded')), 0)::text AS committed_payments
        FROM payments
        WHERE invoice_id = $1
          AND deleted_at IS NULL
      `,
      [invoiceId],
    );

    const refundResult: Array<{ successful_refunds: string }> =
      await manager.query(
        `
          SELECT COALESCE(SUM(r.amount), 0)::text AS successful_refunds
          FROM payment_refunds r
          INNER JOIN payments p ON p.id = r.payment_id
          WHERE p.invoice_id = $1
            AND p.deleted_at IS NULL
            AND r.status = 'succeeded'
        `,
        [invoiceId],
      );

    return {
      successfulPayments: this.toCents(
        paymentResult[0]?.successful_payments ?? '0',
      ),
      reservedPayments: this.toCents(
        paymentResult[0]?.reserved_payments ?? '0',
      ),
      committedPayments: this.toCents(
        paymentResult[0]?.committed_payments ?? '0',
      ),
      successfulRefunds: this.toCents(
        refundResult[0]?.successful_refunds ?? '0',
      ),
    };
  }

  /**
   * Aggregates the financial position of an enrollment from actual
   * transactions. Pending and processing payments reserve part of the
   * outstanding balance; only succeeded payments count as money received.
   */
  private async getFinancialTotals(
    manager: EntityManager,
    enrollmentId: string,
  ) {
    const paymentResult: Array<{
      successful_payments: string;
      reserved_payments: string;
      committed_payments: string;
    }> = await manager.query(
      `
        SELECT
          COALESCE(SUM(amount) FILTER (WHERE status = 'succeeded'), 0)::text AS successful_payments,
          COALESCE(SUM(amount) FILTER (WHERE status IN ('pending', 'processing')), 0)::text AS reserved_payments,
          COALESCE(SUM(amount) FILTER (WHERE status IN ('pending', 'processing', 'succeeded')), 0)::text AS committed_payments
        FROM payments
        WHERE enrollment_id = $1
          AND deleted_at IS NULL
      `,
      [enrollmentId],
    );

    const refundResult: Array<{ successful_refunds: string }> =
      await manager.query(
        `
          SELECT COALESCE(SUM(r.amount), 0)::text AS successful_refunds
          FROM payment_refunds r
          INNER JOIN payments p ON p.id = r.payment_id
          WHERE p.enrollment_id = $1
            AND r.status = 'succeeded'
        `,
        [enrollmentId],
      );

    return {
      successfulPayments: this.toCents(paymentResult[0]?.successful_payments ?? '0'),
      reservedPayments: this.toCents(paymentResult[0]?.reserved_payments ?? '0'),
      committedPayments: this.toCents(paymentResult[0]?.committed_payments ?? '0'),
      successfulRefunds: this.toCents(refundResult[0]?.successful_refunds ?? '0'),
    };
  }

  private async assertListScope(
    actorUserId: string,
    permissionCode: string,
  ): Promise<DataScope> {
    return this.dataScopeService.requireScope(
      actorUserId,
      permissionCode,
    );
  }

  /**
   * Enforces the caller's data scope on a single payment. ALL sees everything;
   * OWN sees only payments belonging to the caller's own student profile.
   * ASSIGNED is not meaningful for payments (trainers do not handle money), so
   * it is treated as ALL.
   */
  private async assertRecordScope(
    actorUserId: string,
    permissionCode: string,
    payment: Payment,
  ): Promise<void> {
    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      permissionCode,
    );

    if (scope === DataScope.ALL || scope === DataScope.ASSIGNED) {
      return;
    }

    if (scope === DataScope.OWN) {
      const studentUserId =
        payment.student?.userId ?? payment.enrollment?.student?.userId;

      if (studentUserId && studentUserId === actorUserId) {
        return;
      }

      throw new ForbiddenException(
        'You do not have access to this payment.',
      );
    }

    throw new ForbiddenException(
      'You do not have access to this payment.',
    );
  }

  private async assertSelfVerificationAllowed(
    actorUserId: string,
    payment: Payment,
  ): Promise<void> {
    const allowSelfVerify = this.configService.get<boolean>(
      'PAYMENTS_ALLOW_SELF_VERIFY',
      false,
    );

    if (allowSelfVerify) {
      return;
    }

    if (payment.createdBy && payment.createdBy === actorUserId) {
      throw new ForbiddenException(
        'You cannot verify a payment you created. Independent verification is required.',
      );
    }
  }

  /**
   * Locks the billing subject before the invoice and payment. Enrollment
   * payments keep the original enrollment-first lock order. Membership
   * payments lock the membership row first so activation and refund operations
   * sharing this transaction serialize on the same row.
   */
  private async lockBillingContext(
    manager: EntityManager,
    subject: { enrollmentId: string | null; invoiceId: string | null },
  ): Promise<{
    enrollment: Enrollment | null;
    membership: StudentMembership | null;
    subscription: Subscription | null;
    billingCycle: SubscriptionBillingCycle | null;
    invoice: Invoice | null;
  }> {
    const invoiceRepo = manager.getRepository(Invoice);

    if (subject.enrollmentId) {
      const enrollment = await manager.getRepository(Enrollment).findOne({
        where: { id: subject.enrollmentId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!enrollment) {
        throw new NotFoundException('Enrollment not found.');
      }

      const invoice = subject.invoiceId
        ? await invoiceRepo.findOne({
            where: { id: subject.invoiceId },
            lock: { mode: 'pessimistic_write' },
          })
        : null;

      return {
        enrollment,
        membership: null,
        subscription: null,
        billingCycle: null,
        invoice,
      };
    }

    if (!subject.invoiceId) {
      throw new BadRequestException(
        'Payment is not linked to an enrollment or invoice.',
      );
    }

    // Read the invoice once without a lock to discover its billing subject,
    // then lock in the global order: subject -> billing cycle (subscriptions
    // only) -> invoice -> payment.
    const initialInvoice = await invoiceRepo.findOne({
      where: { id: subject.invoiceId },
    });

    if (!initialInvoice) {
      throw new NotFoundException('Invoice not found.');
    }

    if (initialInvoice.subscriptionId) {
      const subscription = await manager
        .getRepository(Subscription)
        .findOne({
          where: { id: initialInvoice.subscriptionId },
          lock: { mode: 'pessimistic_write' },
        });

      if (!subscription) {
        throw new NotFoundException('Subscription not found.');
      }

      const billingCycle = await manager
        .getRepository(SubscriptionBillingCycle)
        .findOne({
          where: { invoiceId: initialInvoice.id },
          lock: { mode: 'pessimistic_write' },
        });

      const invoice = await invoiceRepo.findOne({
        where: { id: subject.invoiceId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!invoice) {
        throw new NotFoundException('Invoice not found.');
      }

      if (
        invoice.subscriptionId !== subscription.id ||
        invoice.studentMembershipId !== null ||
        invoice.enrollmentId !== null
      ) {
        throw new BadRequestException(
          'Invoice is not linked to this subscription.',
        );
      }

      return {
        enrollment: null,
        membership: null,
        subscription,
        billingCycle,
        invoice,
      };
    }

    if (!initialInvoice.studentMembershipId) {
      throw new BadRequestException(
        'Invoice is not linked to a membership or subscription.',
      );
    }

    const membership = await manager
      .getRepository(StudentMembership)
      .findOne({
        where: { id: initialInvoice.studentMembershipId },
        lock: { mode: 'pessimistic_write' },
      });

    if (!membership) {
      throw new NotFoundException('Membership not found.');
    }

    const invoice = await invoiceRepo.findOne({
      where: { id: subject.invoiceId },
      lock: { mode: 'pessimistic_write' },
    });

    if (!invoice) {
      throw new NotFoundException('Invoice not found.');
    }

    if (invoice.studentMembershipId !== membership.id) {
      throw new BadRequestException(
        'Invoice is not linked to this membership.',
      );
    }

    return {
      enrollment: null,
      membership,
      subscription: null,
      billingCycle: null,
      invoice,
    };
  }

  async create(
    dto: CreatePaymentDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Payment> {
    const enrollmentId = dto.enrollmentId ?? null;

    // Resolve the payment amount. When dto.amount is omitted (e.g. Bakong
    // KHQR testing), fall back to the invoice's totalAmount so the payment
    // matches the invoice exactly (e.g. 0.1 USD) without manual input.
    let amount: bigint;
    if (dto.amount) {
      amount = this.toCents(dto.amount);
      if (amount <= 0n) {
        throw new BadRequestException(
          'Payment amount must be greater than zero.',
        );
      }
    } else {
      const invoiceRepo = this.dataSource.getRepository(Invoice);
      const invoice = await invoiceRepo.findOne({
        where: { id: dto.invoiceId },
      });
      if (!invoice) {
        throw new NotFoundException('Invoice not found.');
      }
      amount = this.toCents(invoice.totalAmount);
      if (amount <= 0n) {
        throw new BadRequestException(
          'Invoice total amount must be greater than zero.',
        );
      }
    }

    try {
      let isNewPayment = false;

      const saved = await this.dataSource.transaction(async (manager) => {
        const paymentRepo = manager.getRepository(Payment);
        const historyRepo = manager.getRepository(PaymentStatusHistory);

        if (dto.idempotencyKey) {
          const existing = await paymentRepo.findOne({
            where: { idempotencyKey: dto.idempotencyKey },
          });

          if (existing) {
            if (
              existing.enrollmentId !== enrollmentId ||
              existing.invoiceId !== dto.invoiceId ||
              existing.amount !== this.fromCents(amount) ||
              existing.method !== dto.method ||
              existing.provider !== (dto.provider ?? PaymentProvider.MANUAL)
            ) {
              throw new ConflictException(
                'This idempotency key was already used for a different payment.',
              );
            }

            return existing;
          }
        }

        const { enrollment, membership, subscription, invoice } =
          await this.lockBillingContext(manager, {
            enrollmentId,
            invoiceId: dto.invoiceId,
          });

        if (!invoice) {
          throw new NotFoundException('Invoice not found.');
        }

        let studentId: string;
        let currency: string;
        let subjectDescription: string;
        let subjectMetadata: Record<string, string>;

        if (enrollment) {
          if (enrollment.status === EnrollmentStatus.CANCELLED) {
            throw new BadRequestException(
              'Cannot create a payment for a cancelled enrollment.',
            );
          }

          if (
            enrollment.currency !== 'USD' &&
            enrollment.currency !== 'KHR'
          ) {
            throw new BadRequestException(
              'Unsupported enrollment currency.',
            );
          }

          if (invoice.enrollmentId !== enrollment.id) {
            throw new BadRequestException(
              'Invoice does not belong to this enrollment.',
            );
          }

          if (invoice.currency !== enrollment.currency) {
            throw new BadRequestException(
              'Invoice currency does not match the enrollment currency.',
            );
          }

          studentId = invoice.studentId ?? enrollment.studentId;
          currency = enrollment.currency;
          subjectDescription = `enrollment ${enrollment.enrollmentNumber}`;
          subjectMetadata = {
            enrollmentNumber: enrollment.enrollmentNumber,
          };
        } else if (membership) {
          if (
            invoice.enrollmentId !== null ||
            invoice.studentMembershipId !== membership.id
          ) {
            throw new BadRequestException(
              'Invoice does not belong to this membership.',
            );
          }

          if (membership.status !== MembershipStatus.PENDING_PAYMENT) {
            throw new BadRequestException(
              'Payments can only be recorded against a pending membership.',
            );
          }

          if (
            membership.currency !== 'USD' &&
            membership.currency !== 'KHR'
          ) {
            throw new BadRequestException(
              'Unsupported membership currency.',
            );
          }

          if (invoice.currency !== membership.currency) {
            throw new BadRequestException(
              'Invoice currency does not match the membership currency.',
            );
          }

          studentId = invoice.studentId ?? membership.studentId;
          currency = membership.currency;
          subjectDescription = `membership ${membership.membershipNumber}`;
          subjectMetadata = {
            membershipNumber: membership.membershipNumber,
          };
        } else if (subscription) {
          if (
            invoice.enrollmentId !== null ||
            invoice.studentMembershipId !== null ||
            invoice.subscriptionId !== subscription.id
          ) {
            throw new BadRequestException(
              'Invoice does not belong to this subscription.',
            );
          }

          if (
            ![
              SubscriptionStatus.PENDING_PAYMENT,
              SubscriptionStatus.ACTIVE,
              SubscriptionStatus.PAST_DUE,
            ].includes(subscription.status)
          ) {
            throw new BadRequestException(
              'Payments can only be recorded against a pending, active, or past-due subscription.',
            );
          }

          if (
            subscription.currency !== 'USD' &&
            subscription.currency !== 'KHR'
          ) {
            throw new BadRequestException(
              'Unsupported subscription currency.',
            );
          }

          if (invoice.currency !== subscription.currency) {
            throw new BadRequestException(
              'Invoice currency does not match the subscription currency.',
            );
          }

          studentId = invoice.studentId ?? subscription.studentId;
          currency = subscription.currency;
          subjectDescription = `subscription ${subscription.subscriptionNumber}`;
          subjectMetadata = {
            subscriptionNumber: subscription.subscriptionNumber,
          };
        } else {
          throw new BadRequestException(
            'Payment is not linked to a billing subject.',
          );
        }

        if (
          invoice.status === InvoiceStatus.VOID ||
          invoice.status === InvoiceStatus.DRAFT
        ) {
          throw new BadRequestException(
            'Payments can only be recorded against issued invoices.',
          );
        }

        const invoiceTotals = await this.getInvoiceFinancialTotals(
          manager,
          invoice.id,
        );

        const invoiceTotal = this.toCents(invoice.totalAmount);

        // Pending/processing payments reserve part of the invoice balance;
        // successful refunds add money back to the available balance.
        const available =
          invoiceTotal -
          invoiceTotals.committedPayments +
          invoiceTotals.successfulRefunds;

        if (available <= 0n) {
          throw new BadRequestException(
            'This invoice has no available balance.',
          );
        }

        if (amount > available) {
          throw new BadRequestException(
            `Payment exceeds the available invoice balance of ${this.fromCents(
              available,
            )} ${invoice.currency}.`,
          );
        }

        const paymentNumber = await this.generateNumber(
          manager,
          'payment_number_seq',
          'PAY',
        );

        const payment = paymentRepo.create({
          paymentNumber,
          enrollmentId: enrollment?.id ?? null,
          studentId,
          invoiceId: invoice.id,
          amount: this.fromCents(amount),
          currency,
          method: dto.method,
          provider: dto.provider ?? PaymentProvider.MANUAL,
          status: PaymentStatus.PENDING,
          transactionReference: dto.transactionReference ?? null,
          proofUrl: dto.proofUrl ?? null,
          notes: dto.notes ?? null,
          idempotencyKey: dto.idempotencyKey ?? null,
          createdBy: actorUserId,
        });

        const saved = await paymentRepo.save(payment);

        await historyRepo.save(
          historyRepo.create({
            paymentId: saved.id,
            oldStatus: null,
            newStatus: PaymentStatus.PENDING,
            changedBy: actorUserId,
            reason: 'Payment recorded.',
          }),
        );

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'payment.created',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: saved.id,
            description: `Payment ${saved.paymentNumber} recorded for ${subjectDescription}.`,
            newValues: {
              paymentNumber: saved.paymentNumber,
              enrollmentId: saved.enrollmentId,
              studentId: saved.studentId,
              invoiceId: saved.invoiceId,
              amount: saved.amount,
              currency: saved.currency,
              method: saved.method,
              provider: saved.provider,
              status: saved.status,
            },
            metadata: {
              ...subjectMetadata,
              invoiceNumber: invoice.invoiceNumber,
              idempotencyKey: dto.idempotencyKey ?? null,
            },
            ...requestInfo,
          },
          manager,
        );

        isNewPayment = true;
        return saved;
      });

      if (isNewPayment) {
        await this.schedulePaymentVerification(saved.id);
      }

      return saved;
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'Duplicate payment reference or idempotency key.',
        );
      }
      throw error;
    }
  }

  /**
   * Schedules a Bakong payment verification job on the BullMQ queue.
   *
   * The job retries every 3 seconds for up to 200 attempts (~10 minutes).
   * The processor stops polling when the payment succeeds, expires, or the
   * attempt limit is reached, so payments are never left stuck in PENDING.
   */
  async schedulePaymentVerification(paymentId: string): Promise<void> {
    await this.paymentQueue.add(
      'verify-payment',
      { paymentId },
      {
        jobId: `verify-${paymentId}`,
        delay: 3000,
        attempts: 200,
        backoff: {
          type: 'fixed',
          delay: 3000,
        },
        removeOnComplete: true,
        removeOnFail: false,
      },
    );
  }

  /**
   * Attaches a provider transaction reference to a pending payment after the
   * gateway obtained a checkout from the provider. The payment must still be
   * PENDING so its balance reservation is active. This is not a status change,
   * so no status-history row is written; the action is audited separately.
   */
  async attachProviderReference(
    paymentId: string,
    transactionReference: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Payment> {
    return this.dataSource.transaction(async (manager) => {
      const paymentRepo = manager.getRepository(Payment);

      const initial = await paymentRepo.findOne({
        where: { id: paymentId },
      });

      if (!initial) {
        throw new NotFoundException('Payment not found.');
      }

      // Lock the billing subject first, then the invoice (when present), then
      // the payment, consistent with every financial operation in this module.
      await this.lockBillingContext(manager, {
        enrollmentId: initial.enrollmentId,
        invoiceId: initial.invoiceId,
      });

      const payment = await paymentRepo.findOne({
        where: { id: paymentId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!payment) {
        throw new NotFoundException('Payment not found.');
      }

      if (payment.status !== PaymentStatus.PENDING) {
        throw new ConflictException(
          `Payment ${payment.paymentNumber} is ${payment.status} and cannot attach a provider reference.`,
        );
      }

      // Idempotent: a replay with the same reference is a no-op.
      if (payment.transactionReference) {
        return payment;
      }

      payment.transactionReference = transactionReference;

      const saved = await paymentRepo.save(payment);

      await this.auditLogsService.record(
        {
          actorUserId: null,
          action: 'payment.provider_attached',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: saved.id,
          description: `Provider transaction reference ${transactionReference} attached to payment ${saved.paymentNumber}.`,
          newValues: { transactionReference: saved.transactionReference },
          metadata: { transactionReference },
          ...requestInfo,
        },
        manager,
      );

      return saved;
    });
  }

  async verify(
    paymentId: string,
    actorUserId: string,
    reason?: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Payment> {
    return this.dataSource.transaction(async (manager) => {
      const paymentRepo = manager.getRepository(Payment);
      const historyRepo = manager.getRepository(PaymentStatusHistory);

      const initialPayment = await paymentRepo.findOne({
        where: { id: paymentId },
      });

      if (!initialPayment) {
        throw new NotFoundException('Payment not found.');
      }

      // Lock the billing subject first to keep financial operations
      // serialized, then the invoice (when present), then the payment row.
      const { enrollment, membership, subscription, invoice } =
        await this.lockBillingContext(manager, {
          enrollmentId: initialPayment.enrollmentId,
          invoiceId: initialPayment.invoiceId,
        });

      if (!enrollment && !membership && !subscription) {
        throw new BadRequestException(
          'Payment is not linked to a billing subject.',
        );
      }

      const payment = await paymentRepo.findOne({
        where: { id: paymentId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!payment) {
        throw new NotFoundException('Payment not found.');
      }

      if (
        payment.status !== PaymentStatus.PENDING &&
        payment.status !== PaymentStatus.PROCESSING
      ) {
        throw new BadRequestException(
          'Only pending or processing payments can be verified.',
        );
      }

      await this.assertSelfVerificationAllowed(actorUserId, payment);

      if (enrollment) {
        const totals = await this.getFinancialTotals(manager, enrollment.id);

        // The current payment is already included in committedPayments.
        // Verifying it does not increase the committed total.
        const finalPrice = this.toCents(enrollment.finalPrice);

        if (
          totals.committedPayments >
          finalPrice + totals.successfulRefunds
        ) {
          throw new ConflictException(
            'Enrollment financial balance requires reconciliation.',
          );
        }
      }

      if (payment.invoiceId) {
        if (enrollment) {
          if (!invoice || invoice.enrollmentId !== enrollment.id) {
            throw new BadRequestException(
              'Invoice for this payment is missing or invalid.',
            );
          }
        } else if (membership) {
          if (
            !invoice ||
            invoice.enrollmentId !== null ||
            invoice.studentMembershipId !== membership.id
          ) {
            throw new BadRequestException(
              'Invoice for this payment is missing or invalid.',
            );
          }
        } else if (subscription) {
          if (
            !invoice ||
            invoice.enrollmentId !== null ||
            invoice.studentMembershipId !== null ||
            invoice.subscriptionId !== subscription.id
          ) {
            throw new BadRequestException(
              'Invoice for this payment is missing or invalid.',
            );
          }
        } else {
          throw new BadRequestException(
            'Invoice for this payment is missing or invalid.',
          );
        }

        if (invoice.status === InvoiceStatus.VOID) {
          throw new BadRequestException(
            'Cannot verify a payment against a void invoice.',
          );
        }

        const invoiceTotals = await this.getInvoiceFinancialTotals(
          manager,
          invoice.id,
        );
        const invoiceTotal = this.toCents(invoice.totalAmount);

        if (
          invoiceTotals.committedPayments >
          invoiceTotal + invoiceTotals.successfulRefunds
        ) {
          throw new ConflictException(
            'Invoice financial balance requires reconciliation.',
          );
        }
      }

      const studentId =
        enrollment?.studentId ??
        membership?.studentId ??
        subscription?.studentId ??
        payment.studentId;

      if (!studentId) {
        throw new NotFoundException('Student not found.');
      }

      const oldStatus = payment.status;
      const previousReceiptNumber = payment.receiptNumber;

      payment.status = PaymentStatus.SUCCEEDED;
      payment.verifiedBy = actorUserId;
      payment.verifiedAt = new Date();
      payment.receivedAt = new Date();

      await paymentRepo.save(payment);

      const receipt = await this.ensureReceipt(
        manager,
        payment,
        studentId,
        actorUserId,
        requestInfo,
      );

      // Keep the legacy payments.receipt_number column as a mirror of the
      // separate receipt record; never generate an independent number.
      payment.receiptNumber = receipt.receiptNumber;
      await paymentRepo.save(payment);

      await historyRepo.save(
        historyRepo.create({
          paymentId: payment.id,
          oldStatus,
          newStatus: PaymentStatus.SUCCEEDED,
          changedBy: actorUserId,
          reason: reason ?? 'Payment verified.',
        }),
      );

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'payment.verified',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: payment.id,
          description: `Payment ${payment.paymentNumber} verified with receipt ${receipt.receiptNumber}.`,
          oldValues: {
            status: oldStatus,
            receiptNumber: previousReceiptNumber,
          },
          newValues: {
            status: payment.status,
            receiptNumber: payment.receiptNumber,
            verifiedAt: payment.verifiedAt,
          },
          metadata: {
            reason: reason ?? null,
            receiptId: receipt.id,
            invoiceId: payment.invoiceId ?? null,
          },
          ...requestInfo,
        },
        manager,
      );

      if (payment.invoiceId) {
        await this.invoicesService.recalculateStatus(
          manager,
          payment.invoiceId,
          actorUserId,
          requestInfo,
        );
      }

      // Activation commits in the same transaction as the verified payment.
      if (membership) {
        await this.membershipsService.activateAfterPayment(
          manager,
          membership.id,
          actorUserId,
          requestInfo,
        );
      }

      if (subscription && payment.invoiceId) {
        await this.subscriptionsService.settleBillingCycleAfterPayment(
          manager,
          subscription.id,
          payment.invoiceId,
          actorUserId,
          requestInfo,
        );
      }

      // Only a verified successful payment can consume a reserved promotion
      // slot. The update shares the payment transaction and is idempotent.
      if (enrollment) {
        await this.applyPromotionUsageForEnrollment(manager, enrollment.id, requestInfo);
      }

      return payment;
    });
  }

  /**
   * Updates the bakong_md5 field on a payment. Used after QR generation so
   * the scheduled job can look up the MD5 and verify transaction status
   * via Bakong's check_transaction_by_md5 API.
   */
  async updateBakongMd5(
    paymentId: string,
    bakongMd5: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Payment> {
    return this.dataSource.transaction(async (manager) => {
      const paymentRepo = manager.getRepository(Payment);

      const payment = await paymentRepo.findOne({
        where: { id: paymentId },
      });

      if (!payment) {
        throw new NotFoundException('Payment not found.');
      }

      payment.bakongMd5 = bakongMd5;
      const saved = await paymentRepo.save(payment);

      await this.auditLogsService.record(
        {
          actorUserId: null,
          action: 'payment.bakong_md5_updated',
          entityType: 'PAYMENT',
          entityId: saved.id,
          description: `Bakong MD5 updated for payment ${saved.paymentNumber}.`,
          newValues: { bakongMd5 },
          ...requestInfo,
        },
        manager,
      );

      return saved;
    });
  }

  async reject(
    paymentId: string,
    actorUserId: string,
    reason: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Payment> {
    return this.dataSource.transaction(async (manager) => {
      const paymentRepo = manager.getRepository(Payment);
      const historyRepo = manager.getRepository(PaymentStatusHistory);

      const initial = await paymentRepo.findOne({
        where: { id: paymentId },
      });

      if (!initial) {
        throw new NotFoundException('Payment not found.');
      }

      await this.lockBillingContext(manager, {
        enrollmentId: initial.enrollmentId,
        invoiceId: initial.invoiceId,
      });

      const payment = await paymentRepo.findOne({
        where: { id: paymentId },
        lock: { mode: 'pessimistic_write' },
      });

      if (
        !payment ||
        ![
          PaymentStatus.PENDING,
          PaymentStatus.PROCESSING,
        ].includes(payment.status)
      ) {
        throw new BadRequestException(
          'Only pending or processing payments can be rejected.',
        );
      }

      const oldStatus = payment.status;
      payment.status = PaymentStatus.FAILED;

      const saved = await paymentRepo.save(payment);

      await historyRepo.save(
        historyRepo.create({
          paymentId,
          oldStatus,
          newStatus: PaymentStatus.FAILED,
          changedBy: actorUserId,
          reason,
        }),
      );

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'payment.rejected',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: payment.id,
          description: `Payment ${payment.paymentNumber} rejected.`,
          oldValues: { status: oldStatus },
          newValues: { status: saved.status },
          metadata: { reason },
          ...requestInfo,
        },
        manager,
      );

      return saved;
    });
  }

  /**
   * Confirms a payment from a trusted provider webhook. Unlike verify(), this
   * does not require a human actor and does not enforce self-verification; the
   * provider signature is verified before this method is called. Idempotent:
   * an already-succeeded payment is returned unchanged.
   */
  async confirmProviderPayment(
    paymentId: string,
    provider: string,
    providerEventId: string,
    transactionReference: string,
    expectedAmount: string,
    expectedCurrency: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Payment> {
    return this.dataSource.transaction(async (manager) => {
      const paymentRepo = manager.getRepository(Payment);
      const historyRepo = manager.getRepository(PaymentStatusHistory);

      const initial = await paymentRepo.findOne({
        where: { id: paymentId },
      });

      if (!initial) {
        throw new NotFoundException('Payment not found.');
      }

      // Lock the billing subject first, then the invoice (when present), then
      // the payment, to serialize financial operations consistently.
      const { enrollment, membership, subscription, invoice } =
        await this.lockBillingContext(manager, {
          enrollmentId: initial.enrollmentId,
          invoiceId: initial.invoiceId,
        });

      if (!enrollment && !membership && !subscription) {
        throw new BadRequestException(
          'Payment is not linked to a billing subject.',
        );
      }

      const payment = await paymentRepo.findOne({
        where: { id: paymentId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!payment) {
        throw new NotFoundException('Payment not found.');
      }

      // Validate the provider amount/currency against the recorded payment
      // under the lock, so a tampered or misrouted webhook cannot apply.
      if (payment.amount !== expectedAmount || payment.currency !== expectedCurrency) {
        throw new BadRequestException(
          `Provider amount ${expectedAmount} ${expectedCurrency} does not match payment ${payment.amount} ${payment.currency}.`,
        );
      }

      const studentId =
        enrollment?.studentId ??
        membership?.studentId ??
        subscription?.studentId ??
        payment.studentId;

      if (payment.status === PaymentStatus.SUCCEEDED) {
        // Idempotent retry: reuse the receipt if it already exists, and make
        // sure the invoice status reflects the final payment state.
        const existingReceipt = await manager.getRepository(PaymentReceipt).findOne({
          where: { paymentId: payment.id },
        });

        if (!existingReceipt) {
          if (!studentId) {
            throw new NotFoundException('Student not found.');
          }

          const receipt = await this.ensureReceipt(
            manager,
            payment,
            studentId,
            null,
            requestInfo,
          );
          payment.receiptNumber = receipt.receiptNumber;
          await paymentRepo.save(payment);
        } else if (payment.receiptNumber !== existingReceipt.receiptNumber) {
          payment.receiptNumber = existingReceipt.receiptNumber;
          await paymentRepo.save(payment);
        }

        if (payment.invoiceId) {
          await this.invoicesService.recalculateStatus(
            manager,
            payment.invoiceId,
            null,
            requestInfo,
          );
        }

        if (subscription && payment.invoiceId) {
          await this.subscriptionsService.settleBillingCycleAfterPayment(
            manager,
            subscription.id,
            payment.invoiceId,
            null,
            requestInfo,
          );
        }

        // Idempotent webhook retry: applying an already-APPLIED usage is a
        // no-op, but this also repairs an enrollment whose usage has not yet
        // been marked applied.
        if (enrollment) {
          await this.applyPromotionUsageForEnrollment(manager, enrollment.id, requestInfo);
        }

        return payment;
      }

      if (
        payment.status !== PaymentStatus.PENDING &&
        payment.status !== PaymentStatus.PROCESSING
      ) {
        throw new ConflictException(
          `Payment ${payment.paymentNumber} is ${payment.status} and cannot be confirmed by provider.`,
        );
      }

      if (payment.invoiceId) {
        if (!invoice) {
          throw new BadRequestException(
            'Invoice for this payment is missing or invalid.',
          );
        }

        if (enrollment) {
          if (invoice.enrollmentId !== enrollment.id) {
            throw new BadRequestException(
              'Invoice for this payment is missing or invalid.',
            );
          }
        } else if (membership) {
          if (
            invoice.enrollmentId !== null ||
            invoice.studentMembershipId !== membership.id
          ) {
            throw new BadRequestException(
              'Invoice for this payment is missing or invalid.',
            );
          }
        } else if (subscription) {
          if (
            invoice.enrollmentId !== null ||
            invoice.studentMembershipId !== null ||
            invoice.subscriptionId !== subscription.id
          ) {
            throw new BadRequestException(
              'Invoice for this payment is missing or invalid.',
            );
          }
        } else {
          throw new BadRequestException(
            'Invoice for this payment is missing or invalid.',
          );
        }

        if (invoice.status === InvoiceStatus.VOID) {
          throw new BadRequestException(
            'Cannot confirm a payment against a void invoice.',
          );
        }

        const invoiceTotals = await this.getInvoiceFinancialTotals(
          manager,
          invoice.id,
        );
        const invoiceTotal = this.toCents(invoice.totalAmount);
        const available =
          invoiceTotal -
          invoiceTotals.committedPayments +
          invoiceTotals.successfulRefunds;

        if (available < 0n) {
          throw new ConflictException(
            'Invoice financial balance requires reconciliation.',
          );
        }
      }

      if (!studentId) {
        throw new NotFoundException('Student not found.');
      }

      const oldStatus = payment.status;
      payment.status = PaymentStatus.SUCCEEDED;
      payment.verifiedAt = new Date();
      payment.receivedAt = new Date();
      // Provider confirmation is not a human verification; verifiedBy stays null.

      await paymentRepo.save(payment);

      const receipt = await this.ensureReceipt(
        manager,
        payment,
        studentId,
        null,
        requestInfo,
      );

      // Keep the legacy column as a mirror of the separate receipt record.
      payment.receiptNumber = receipt.receiptNumber;
      await paymentRepo.save(payment);

      await historyRepo.save(
        historyRepo.create({
          paymentId: payment.id,
          oldStatus,
          newStatus: PaymentStatus.SUCCEEDED,
          changedBy: null,
          reason: `Provider ${provider} confirmed payment ${providerEventId}.`,
        }),
      );

      await this.auditLogsService.record(
        {
          actorUserId: null,
          action: 'payment.provider_confirmed',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: payment.id,
          description: `Payment ${payment.paymentNumber} confirmed by provider ${provider} with receipt ${receipt.receiptNumber}.`,
          oldValues: { status: oldStatus },
          newValues: {
            status: payment.status,
            receiptNumber: payment.receiptNumber,
          },
          metadata: {
            provider,
            providerEventId,
            transactionReference,
            receiptId: receipt.id,
            invoiceId: payment.invoiceId ?? null,
          },
          ...requestInfo,
        },
        manager,
      );

      if (payment.invoiceId) {
        await this.invoicesService.recalculateStatus(
          manager,
          payment.invoiceId,
          null,
          requestInfo,
        );
      }

      // Activation commits in the same transaction as the provider-confirmed
      // payment.
      if (membership) {
        await this.membershipsService.activateAfterPayment(
          manager,
          membership.id,
          null,
          requestInfo,
        );
      }

      if (subscription && payment.invoiceId) {
        await this.subscriptionsService.settleBillingCycleAfterPayment(
          manager,
          subscription.id,
          payment.invoiceId,
          null,
          requestInfo,
        );
      }

      // Only a signed provider confirmation can consume the reserved slot.
      if (enrollment) {
        await this.applyPromotionUsageForEnrollment(manager, enrollment.id, requestInfo);
      }

      // Confirm the enrollment when its payment succeeds. A pending payment
      // that is verified transitions the enrollment to CONFIRMED so the guest
      // can see their registration as paid.
      if (
        enrollment &&
        enrollment.status === EnrollmentStatus.PENDING
      ) {
        const oldStatus = enrollment.status;
        enrollment.status = EnrollmentStatus.CONFIRMED;
        enrollment.confirmedAt = new Date();

        await manager.getRepository(Enrollment).save(enrollment);

        await manager.getRepository(EnrollmentStatusHistory).save(
          manager.getRepository(EnrollmentStatusHistory).create({
            enrollmentId: enrollment.id,
            oldStatus,
            newStatus: EnrollmentStatus.CONFIRMED,
            changedBy: null,
            reason: 'Payment verified; enrollment confirmed.',
          }),
        );

        await this.auditLogsService.record(
          {
            actorUserId: null,
            action: 'enrollment.confirmed_after_payment',
            entityType: 'ENROLLMENT',
            entityId: enrollment.id,
            description: `Enrollment ${enrollment.enrollmentNumber} confirmed after verified payment ${payment.paymentNumber}.`,
            oldValues: { status: oldStatus },
            newValues: { status: enrollment.status, confirmedAt: enrollment.confirmedAt },
            ...requestInfo,
          },
          manager,
        );
      }

      return payment;
    });
  }

  /**
   * Marks a payment failed from a trusted provider webhook (e.g. a declined
   * or cancelled transaction). Idempotent: terminal states are returned
   * unchanged.
   */
  async failProviderPayment(
    paymentId: string,
    provider: string,
    providerEventId: string,
    transactionReference: string,
    expectedAmount: string,
    expectedCurrency: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Payment> {
    return this.dataSource.transaction(async (manager) => {
      const paymentRepo = manager.getRepository(Payment);
      const historyRepo = manager.getRepository(PaymentStatusHistory);

      const initial = await paymentRepo.findOne({
        where: { id: paymentId },
      });

      if (!initial) {
        throw new NotFoundException('Payment not found.');
      }

      const payment = await paymentRepo.findOne({
        where: { id: paymentId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!payment) {
        throw new NotFoundException('Payment not found.');
      }

      if (payment.amount !== expectedAmount || payment.currency !== expectedCurrency) {
        throw new BadRequestException(
          `Provider amount ${expectedAmount} ${expectedCurrency} does not match payment ${payment.amount} ${payment.currency}.`,
        );
      }

      if (
        payment.status === PaymentStatus.SUCCEEDED ||
        payment.status === PaymentStatus.FAILED ||
        payment.status === PaymentStatus.CANCELLED
      ) {
        return payment;
      }

      const oldStatus = payment.status;
      payment.status = PaymentStatus.FAILED;

      const saved = await paymentRepo.save(payment);

      await historyRepo.save(
        historyRepo.create({
          paymentId: saved.id,
          oldStatus,
          newStatus: PaymentStatus.FAILED,
          changedBy: null,
          reason: `Provider ${provider} reported ${providerEventId}.`,
        }),
      );

      await this.auditLogsService.record(
        {
          actorUserId: null,
          action: 'payment.provider_failed',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: saved.id,
          description: `Payment ${saved.paymentNumber} marked failed by provider ${provider}.`,
          oldValues: { status: oldStatus },
          newValues: { status: saved.status },
          metadata: {
            provider,
            providerEventId,
            transactionReference,
          },
          ...requestInfo,
        },
        manager,
      );

      return saved;
    });
  }

  /**
   * Marks a payment cancelled from a trusted provider webhook (e.g. the user
   * abandoned the QR or the transaction was voided). Idempotent: terminal
   * states are returned unchanged. Unlike a failure, a cancelled payment does
   * not represent a declined attempt and is reported separately.
   */
  async cancelProviderPayment(
    paymentId: string,
    provider: string,
    providerEventId: string,
    transactionReference: string,
    expectedAmount: string,
    expectedCurrency: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Payment> {
    return this.dataSource.transaction(async (manager) => {
      const paymentRepo = manager.getRepository(Payment);
      const historyRepo = manager.getRepository(PaymentStatusHistory);

      const initial = await paymentRepo.findOne({
        where: { id: paymentId },
      });

      if (!initial) {
        throw new NotFoundException('Payment not found.');
      }

      // Lock the billing subject first, then the invoice (when present), then
      // the payment, consistent with every other financial operation here.
      await this.lockBillingContext(manager, {
        enrollmentId: initial.enrollmentId,
        invoiceId: initial.invoiceId,
      });

      const payment = await paymentRepo.findOne({
        where: { id: paymentId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!payment) {
        throw new NotFoundException('Payment not found.');
      }

      if (payment.amount !== expectedAmount || payment.currency !== expectedCurrency) {
        throw new BadRequestException(
          `Provider amount ${expectedAmount} ${expectedCurrency} does not match payment ${payment.amount} ${payment.currency}.`,
        );
      }

      if (
        payment.status === PaymentStatus.SUCCEEDED ||
        payment.status === PaymentStatus.FAILED ||
        payment.status === PaymentStatus.CANCELLED
      ) {
        return payment;
      }

      const oldStatus = payment.status;
      payment.status = PaymentStatus.CANCELLED;

      const saved = await paymentRepo.save(payment);

      await historyRepo.save(
        historyRepo.create({
          paymentId,
          oldStatus,
          newStatus: PaymentStatus.CANCELLED,
          changedBy: null,
          reason: `Provider ${provider} reported ${providerEventId}.`,
        }),
      );

      await this.auditLogsService.record(
        {
          actorUserId: null,
          action: 'payment.provider_cancelled',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: saved.id,
          description: `Payment ${saved.paymentNumber} cancelled by provider ${provider}.`,
          oldValues: { status: oldStatus },
          newValues: { status: saved.status },
          metadata: {
            provider,
            providerEventId,
            transactionReference,
          },
          ...requestInfo,
        },
        manager,
      );

      return saved;
    });
  }

  async findAll(
    query: QueryPaymentDto,
    actorUserId: string,
  ): Promise<{
    data: Payment[];
    pagination: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    };
  }> {
    const scope = await this.assertListScope(
      actorUserId,
      'payments.read',
    );

    const page = query.page ?? 1;
    const limit = query.limit ?? 10;

    const qb = this.paymentRepository
      .createQueryBuilder('payment')
      .leftJoinAndSelect('payment.enrollment', 'enrollment')
      .leftJoinAndSelect('enrollment.student', 'student')
      .leftJoinAndSelect('payment.student', 'payer')
      .leftJoinAndSelect('payment.invoice', 'invoice')
      .leftJoinAndSelect(
        'invoice.studentMembership',
        'studentMembership',
      )
      .leftJoinAndSelect('invoice.subscription', 'subscription')
      .where('payment.deletedAt IS NULL');

    if (scope === DataScope.OWN) {
      qb.andWhere(
        '(payer.userId = :actorUserId OR student.userId = :actorUserId)',
        { actorUserId },
      );
    }

    if (query.enrollmentId) {
      qb.andWhere('payment.enrollmentId = :enrollmentId', {
        enrollmentId: query.enrollmentId,
      });
    }

    if (query.subscriptionId) {
      qb.andWhere('invoice.subscriptionId = :subscriptionId', {
        subscriptionId: query.subscriptionId,
      });
    }

    if (query.studentId) {
      qb.andWhere(
        '(payment.studentId = :studentId OR enrollment.studentId = :studentId)',
        { studentId: query.studentId },
      );
    }

    if (query.status) {
      qb.andWhere('payment.status = :status', {
        status: query.status,
      });
    }

    if (query.method) {
      qb.andWhere('payment.method = :method', {
        method: query.method,
      });
    }

    if (query.provider) {
      qb.andWhere('payment.provider = :provider', {
        provider: query.provider,
      });
    }

    if (query.search) {
      qb.andWhere(
        `(
          payment.paymentNumber ILIKE :search
          OR payment.transactionReference ILIKE :search
          OR payment.receiptNumber ILIKE :search
        )`,
        { search: `%${query.search.trim()}%` },
      );
    }

    if (query.dateFrom) {
      qb.andWhere('payment.createdAt >= :dateFrom', {
        dateFrom: query.dateFrom,
      });
    }

    if (query.dateTo) {
      qb.andWhere(
        `payment.createdAt < (:dateTo::date + INTERVAL '1 day')`,
        { dateTo: query.dateTo },
      );
    }

    const [data, total] = await qb
      .orderBy('payment.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      data,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(
    id: string,
    actorUserId: string,
  ): Promise<Payment> {
    const payment = await this.paymentRepository.findOne({
      where: { id },
      relations: {
        enrollment: {
          student: true,
          batch: true,
        },
        student: true,
        invoice: {
          studentMembership: {
            plan: true,
          },
          subscription: {
            plan: true,
          },
        },
        statusHistory: true,
        refunds: true,
      },
    });

    if (!payment) {
      throw new NotFoundException('Payment not found.');
    }

    await this.assertRecordScope(
      actorUserId,
      'payments.read',
      payment,
    );

    return payment;
  }

  /**
   * Resolves a non-deleted payment by its provider transaction reference.
   * Used by the webhook pipeline to map a provider event to the recorded
   * payment before applying a state change. Returns null when no payment
   * matches, so the caller can acknowledge without retrying.
   */
  /**
   * Finds all pending/processing Bakong payments that have a stored MD5 hash,
   * so the scheduled job can verify their status via Bakong's
   * check_transaction_by_md5 API.
   */
  async findPendingBakongPaymentsWithMd5(): Promise<Payment[]> {
    return this.paymentRepository.find({
      where: {
        provider: PaymentProvider.BAKONG,
        status: PaymentStatus.PENDING,
        bakongMd5: Not(IsNull()),
        deletedAt: IsNull(),
      },
    });
  }

  /**
   * Finds a payment by ID without enforcing data scope. Used internally by
   * the verification worker and other trusted backend operations.
   */
  async findById(id: string): Promise<Payment | null> {
    return this.paymentRepository.findOne({
      where: { id, deletedAt: IsNull() },
    });
  }

  /**
   * Confirms a Bakong payment as PAID inside a PostgreSQL transaction.
   *
   * Idempotent: if the payment is already SUCCEEDED, it is returned unchanged.
   * Uses a unique constraint on `transaction_hash` to prevent duplicate
   * crediting of the same payment.
   */
  async confirmBakongPayment(params: {
    paymentId: string;
    transactionHash: string;
    senderAccountId: string | null;
    amount: string;
    currency: string;
    receiverAccountId: string;
  }): Promise<Payment> {
    return this.dataSource.transaction(async (manager) => {
      const paymentRepo = manager.getRepository(Payment);
      const historyRepo = manager.getRepository(PaymentStatusHistory);

      const payment = await paymentRepo.findOne({
        where: { id: params.paymentId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!payment) {
        throw new NotFoundException('Payment not found.');
      }

      // Idempotent: already succeeded.
      if (payment.status === PaymentStatus.SUCCEEDED) {
        return payment;
      }

      if (
        payment.status !== PaymentStatus.PENDING &&
        payment.status !== PaymentStatus.PROCESSING
      ) {
        throw new ConflictException(
          `Payment ${payment.paymentNumber} is ${payment.status} and cannot be confirmed.`,
        );
      }

      // Validate transaction details before confirming to prevent
      // misrouted or tampered transactions from crediting the wrong payment.
      if (payment.amount !== params.amount) {
        throw new BadRequestException(
          `Bakong transaction amount ${params.amount} does not match payment ${payment.amount}.`,
        );
      }

      if (payment.currency !== params.currency) {
        throw new BadRequestException(
          `Bakong transaction currency ${params.currency} does not match payment ${payment.currency}.`,
        );
      }

      if (payment.receiverAccountId !== params.receiverAccountId) {
        throw new BadRequestException(
          `Bakong transaction receiver ${params.receiverAccountId} does not match payment receiver ${payment.receiverAccountId}.`,
        );
      }

      const oldStatus = payment.status;
      payment.status = PaymentStatus.SUCCEEDED;
      payment.transactionHash = params.transactionHash;
      payment.paidAt = new Date();
      payment.receivedAt = new Date();

      const saved = await paymentRepo.save(payment);

      await historyRepo.save(
        historyRepo.create({
          paymentId: saved.id,
          oldStatus,
          newStatus: PaymentStatus.SUCCEEDED,
          changedBy: null,
          reason: `Bakong transaction confirmed: ${params.transactionHash}`,
        }),
      );

      return saved;
    });
  }

  /**
   * Marks a payment as EXPIRED. Idempotent: terminal states are unchanged.
   */
  async markExpired(paymentId: string): Promise<Payment | null> {
    return this.dataSource.transaction(async (manager) => {
      const paymentRepo = manager.getRepository(Payment);
      const historyRepo = manager.getRepository(PaymentStatusHistory);

      const payment = await paymentRepo.findOne({
        where: { id: paymentId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!payment) {
        return null;
      }

      if (payment.status === PaymentStatus.EXPIRED) {
        return payment;
      }

      if (
        payment.status === PaymentStatus.SUCCEEDED ||
        payment.status === PaymentStatus.FAILED ||
        payment.status === PaymentStatus.CANCELLED
      ) {
        return payment;
      }

      const oldStatus = payment.status;
      payment.status = PaymentStatus.EXPIRED;

      const saved = await paymentRepo.save(payment);

      await historyRepo.save(
        historyRepo.create({
          paymentId: saved.id,
          oldStatus,
          newStatus: PaymentStatus.EXPIRED,
          changedBy: null,
          reason: 'Payment QR expired.',
        }),
      );

      return saved;
    });
  }

  /**
   * Marks a payment as FAILED. Idempotent: terminal states are unchanged.
   */
  async markFailed(paymentId: string): Promise<Payment | null> {
    return this.dataSource.transaction(async (manager) => {
      const paymentRepo = manager.getRepository(Payment);
      const historyRepo = manager.getRepository(PaymentStatusHistory);

      const payment = await paymentRepo.findOne({
        where: { id: paymentId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!payment) {
        return null;
      }

      if (
        payment.status === PaymentStatus.SUCCEEDED ||
        payment.status === PaymentStatus.FAILED ||
        payment.status === PaymentStatus.CANCELLED ||
        payment.status === PaymentStatus.EXPIRED
      ) {
        return payment;
      }

      const oldStatus = payment.status;
      payment.status = PaymentStatus.FAILED;

      const saved = await paymentRepo.save(payment);

      await historyRepo.save(
        historyRepo.create({
          paymentId: saved.id,
          oldStatus,
          newStatus: PaymentStatus.FAILED,
          changedBy: null,
          reason: 'Bakong transaction failed.',
        }),
      );

      return saved;
    });
  }

  /**
   * Flags a payment for manual review (e.g. amount/currency mismatch).
   * Sets status to FAILED so it is excluded from normal processing.
   */
  async flagForReview(paymentId: string): Promise<Payment | null> {
    return this.markFailed(paymentId);
  }

  async findByTransactionReference(
    transactionReference: string,
  ): Promise<Payment | null> {
    if (!transactionReference || transactionReference.trim().length === 0) {
      return null;
    }

    return this.paymentRepository.findOne({
      where: {
        transactionReference: transactionReference.trim(),
        deletedAt: IsNull(),
      },
    });
  }

  /**
   * Returns a calculated financial summary for an enrollment. The balance is
   * derived from actual transactions, never from a stored column:
   *
   *   outstanding = finalPrice - successfulPayments + successfulRefunds
   *
   * Pending/processing payments are reported separately as reserved and do
   * not reduce the actual outstanding balance, but they do reduce the amount
   * available for a new payment.
   */
  async getBalance(
    enrollmentId: string,
    actorUserId: string,
  ): Promise<{
    enrollmentId: string;
    enrollmentNumber: string;
    currency: string;
    finalPrice: string;
    successfulPayments: string;
    reservedPayments: string;
    successfulRefunds: string;
    outstanding: string;
    availableForNewPayment: string;
  }> {
    const enrollment = await this.enrollmentRepository.findOne({
      where: { id: enrollmentId },
      relations: { student: true },
    });

    if (!enrollment) {
      throw new NotFoundException('Enrollment not found.');
    }

    await this.assertRecordScope(
      actorUserId,
      'payments.read',
      {
        id: '',
        enrollmentId: enrollment.id,
        enrollment,
      } as unknown as Payment,
    );

    // Re-read totals with a fresh query (no lock needed for a read-only view).
    const totals = await this.getFinancialTotals(
      this.dataSource.manager,
      enrollment.id,
    );

    const finalPrice = this.toCents(enrollment.finalPrice);
    const outstanding =
      finalPrice - totals.successfulPayments + totals.successfulRefunds;
    const availableForNewPayment =
      finalPrice - totals.committedPayments + totals.successfulRefunds;

    return {
      enrollmentId: enrollment.id,
      enrollmentNumber: enrollment.enrollmentNumber,
      currency: enrollment.currency,
      finalPrice: this.fromCents(finalPrice),
      successfulPayments: this.fromCents(totals.successfulPayments),
      reservedPayments: this.fromCents(totals.reservedPayments),
      successfulRefunds: this.fromCents(totals.successfulRefunds),
      outstanding: this.fromCents(outstanding),
      availableForNewPayment: this.fromCents(
        availableForNewPayment > 0n ? availableForNewPayment : 0n,
      ),
    };
  }
}
