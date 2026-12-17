import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { ConfigService } from '@nestjs/config';

import { Payment } from './entities/payment.entity.js';
import { PaymentRefund } from './entities/payment-refund.entity.js';
import { PaymentRefundStatusHistory } from './entities/payment-refund-status-history.entity.js';

import { Enrollment } from '../enrollments/entities/enrollment.entity.js';
import { StudentMembership } from '../memberships/entities/student-membership.entity.js';
import { Subscription } from '../subscriptions/entities/subscription.entity.js';
import { SubscriptionBillingCycle } from '../subscriptions/entities/subscription-billing-cycle.entity.js';
import { Invoice } from '../invoices/entities/invoice.entity.js';
import { InvoicesService } from '../invoices/invoices.service.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { DataScopeService } from '../permissions/data-scope.service.js';
import { DataScope } from '../permissions/enums/data-scope.enum.js';
import { getAcademyToday } from '../batches/utils/academy-date.util.js';
import type { AuditRequestInfo } from '../../common/request-info.js';

import { CreateRefundDto } from './dto/create-refund.dto.js';
import { ProcessRefundDto } from './dto/process-refund.dto.js';

import { PaymentStatus } from './enums/payment-status.enum.js';
import { RefundStatus } from './enums/refund-status.enum.js';

/** PostgreSQL error code for a unique-constraint violation. */
const UNIQUE_VIOLATION = '23505';

const AUDIT_ENTITY_TYPE = 'REFUND';

/** Refund statuses that reserve part of the refundable amount. */
const ACTIVE_REFUND_STATUSES = [
  RefundStatus.PENDING,
  RefundStatus.APPROVED,
  RefundStatus.PROCESSING,
  RefundStatus.SUCCEEDED,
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
export class RefundsService {
  constructor(
    @InjectRepository(PaymentRefund)
    private readonly refundRepository: Repository<PaymentRefund>,

    @InjectRepository(PaymentRefundStatusHistory)
    private readonly refundHistoryRepository: Repository<PaymentRefundStatusHistory>,

    @InjectRepository(Payment)
    private readonly paymentRepository: Repository<Payment>,

    @InjectRepository(Enrollment)
    private readonly enrollmentRepository: Repository<Enrollment>,

    private readonly dataSource: DataSource,
    private readonly auditLogsService: AuditLogsService,
    private readonly dataScopeService: DataScopeService,
    private readonly configService: ConfigService,
    private readonly invoicesService: InvoicesService,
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

  private async generateRefundNumber(manager: EntityManager): Promise<string> {
    const result: Array<{ sequence: string }> = await manager.query(
      `SELECT nextval('refund_number_seq') AS sequence`,
    );

    const sequence = Number(result[0]?.sequence);

    if (!Number.isInteger(sequence) || sequence <= 0) {
      throw new Error('Failed to generate a refund number.');
    }

    const year = getAcademyToday().slice(0, 4);

    return `REF-${year}-${String(sequence).padStart(6, '0')}`;
  }

  /**
   * Locks the billing subject, invoice (when present) and then the payment in
   * the same order as payment operations so refunds cannot deadlock.
   */
  private async lockEnrollmentAndPayment(
    manager: EntityManager,
    enrollmentId: string | null,
    paymentId: string,
    invoiceId: string | null = null,
  ): Promise<{
    enrollment: Enrollment | null;
    membership: StudentMembership | null;
    subscription: Subscription | null;
    payment: Payment;
  }> {
    let enrollment: Enrollment | null = null;
    let membership: StudentMembership | null = null;
    let subscription: Subscription | null = null;

    if (enrollmentId) {
      enrollment = await manager.getRepository(Enrollment).findOne({
        where: { id: enrollmentId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!enrollment) {
        throw new NotFoundException('Enrollment not found.');
      }
    } else if (invoiceId) {
      // Membership and subscription payments have no enrollment to lock. Read
      // the invoice once to discover its billing subject, then lock the
      // subject (and billing cycle for subscriptions) before the invoice.
      const initialInvoice = await manager.getRepository(Invoice).findOne({
        where: { id: invoiceId },
      });

      if (!initialInvoice) {
        throw new NotFoundException('Invoice not found.');
      }

      if (initialInvoice.subscriptionId) {
        subscription = await manager
          .getRepository(Subscription)
          .findOne({
            where: { id: initialInvoice.subscriptionId },
            lock: { mode: 'pessimistic_write' },
          });

        if (!subscription) {
          throw new NotFoundException('Subscription not found.');
        }

        await manager
          .getRepository(SubscriptionBillingCycle)
          .findOne({
            where: { invoiceId: initialInvoice.id },
            lock: { mode: 'pessimistic_write' },
          });
      } else if (initialInvoice.studentMembershipId) {
        membership = await manager
          .getRepository(StudentMembership)
          .findOne({
            where: { id: initialInvoice.studentMembershipId },
            lock: { mode: 'pessimistic_write' },
          });

        if (!membership) {
          throw new NotFoundException('Membership not found.');
        }
      } else {
        throw new BadRequestException(
          'Invoice is not linked to a membership or subscription.',
        );
      }
    } else {
      throw new BadRequestException(
        'Payment is not linked to an enrollment or invoice.',
      );
    }

    // Lock order must match payment operations: subject, billing cycle
    // (already locked above), invoice, payment.
    if (invoiceId) {
      await manager.getRepository(Invoice).findOne({
        where: { id: invoiceId },
        lock: { mode: 'pessimistic_write' },
      });
    }

    const payment = await manager.getRepository(Payment).findOne({
      where: { id: paymentId },
      lock: { mode: 'pessimistic_write' },
    });

    if (!payment) {
      throw new NotFoundException('Payment not found.');
    }

    return { enrollment, membership, subscription, payment };
  }

  private async assertRefundScope(
    actorUserId: string,
    refund: PaymentRefund,
  ): Promise<void> {
    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      'refunds.create',
    );

    if (scope === DataScope.ALL || scope === DataScope.ASSIGNED) {
      return;
    }

    if (scope === DataScope.OWN) {
      const studentUserId =
        refund.payment?.student?.userId ??
        refund.payment?.enrollment?.student?.userId;

      if (studentUserId && studentUserId === actorUserId) {
        return;
      }

      throw new ForbiddenException(
        'You do not have access to this refund.',
      );
    }

    throw new ForbiddenException(
      'You do not have access to this refund.',
    );
  }

  private async assertDifferentApprover(
    refund: PaymentRefund,
    actorUserId: string,
  ): Promise<void> {
    const requireDifferentApprover = this.configService.get<boolean>(
      'REFUNDS_REQUIRE_DIFFERENT_APPROVER',
      true,
    );

    if (!requireDifferentApprover) {
      return;
    }

    if (refund.requestedBy === actorUserId) {
      throw new ForbiddenException(
        'You cannot approve a refund you requested. A different authorized user must approve it.',
      );
    }
  }

  async create(
    paymentId: string,
    dto: CreateRefundDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<PaymentRefund> {
    const amount = this.toCents(dto.amount);

    if (amount <= 0n) {
      throw new BadRequestException('Refund amount must be positive.');
    }

    try {
      return await this.dataSource.transaction(async (manager) => {
        const refundRepo = manager.getRepository(PaymentRefund);
        const historyRepo = manager.getRepository(
          PaymentRefundStatusHistory,
        );

        const initial = await this.paymentRepository.findOne({
          where: { id: paymentId },
        });

        if (!initial) {
          throw new NotFoundException('Payment not found.');
        }

        const { enrollment, membership, subscription, payment } =
          await this.lockEnrollmentAndPayment(
            manager,
            initial.enrollmentId,
            paymentId,
            initial.invoiceId,
          );

        if (payment.status !== PaymentStatus.SUCCEEDED) {
          throw new BadRequestException(
            'Only successful payments can be refunded.',
          );
        }

        const result: Array<{ total: string }> = await manager.query(
          `
            SELECT COALESCE(SUM(amount), 0)::text AS total
            FROM payment_refunds
            WHERE payment_id = $1
              AND status IN ('pending', 'approved', 'processing', 'succeeded')
          `,
          [paymentId],
        );

        const alreadyReserved = this.toCents(result[0]?.total ?? '0');
        const originalAmount = this.toCents(payment.amount);
        const refundable = originalAmount - alreadyReserved;

        if (amount > refundable) {
          throw new BadRequestException(
            'Refund amount exceeds the remaining refundable amount.',
          );
        }

        const refundNumber = await this.generateRefundNumber(manager);

        const refund = refundRepo.create({
          refundNumber,
          paymentId,
          amount: dto.amount,
          reason: dto.reason,
          status: RefundStatus.PENDING,
          requestedBy: actorUserId,
        });

        const saved = await refundRepo.save(refund);

        await historyRepo.save(
          historyRepo.create({
            refundId: saved.id,
            oldStatus: null,
            newStatus: RefundStatus.PENDING,
            changedBy: actorUserId,
            reason: dto.reason,
          }),
        );

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'refund.created',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: saved.id,
            description: `Refund ${saved.refundNumber} requested for payment ${payment.paymentNumber}.`,
            newValues: {
              refundNumber: saved.refundNumber,
              paymentId: saved.paymentId,
              amount: saved.amount,
              status: saved.status,
            },
            metadata: {
              paymentNumber: payment.paymentNumber,
              enrollmentNumber: enrollment?.enrollmentNumber ?? null,
              membershipNumber: membership?.membershipNumber ?? null,
              subscriptionNumber: subscription?.subscriptionNumber ?? null,
              reason: dto.reason,
            },
            ...requestInfo,
          },
          manager,
        );

        return saved;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'Duplicate refund reference.',
        );
      }
      throw error;
    }
  }

  async approve(
    refundId: string,
    actorUserId: string,
    reason?: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<PaymentRefund> {
    return this.changeStatus(
      refundId,
      RefundStatus.APPROVED,
      actorUserId,
      reason ?? 'Refund approved.',
      requestInfo,
    );
  }

  async reject(
    refundId: string,
    actorUserId: string,
    reason: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<PaymentRefund> {
    return this.changeStatus(
      refundId,
      RefundStatus.REJECTED,
      actorUserId,
      reason,
      requestInfo,
    );
  }

  async markProcessing(
    refundId: string,
    actorUserId: string,
    reason?: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<PaymentRefund> {
    return this.changeStatus(
      refundId,
      RefundStatus.PROCESSING,
      actorUserId,
      reason ?? 'Refund processing started.',
      requestInfo,
    );
  }

  async complete(
    refundId: string,
    actorUserId: string,
    dto: ProcessRefundDto,
    requestInfo: AuditRequestInfo = {},
  ): Promise<PaymentRefund> {
    return this.dataSource.transaction(async (manager) => {
      const refundRepo = manager.getRepository(PaymentRefund);
      const historyRepo = manager.getRepository(
        PaymentRefundStatusHistory,
      );

      const initial = await refundRepo.findOne({
        where: { id: refundId },
      });

      if (!initial) {
        throw new NotFoundException('Refund not found.');
      }

      const payment = await this.paymentRepository.findOne({
        where: { id: initial.paymentId },
      });

      if (!payment) {
        throw new NotFoundException('Payment not found.');
      }

      const { enrollment, membership, subscription } =
        await this.lockEnrollmentAndPayment(
          manager,
          payment.enrollmentId,
          initial.paymentId,
          payment.invoiceId,
        );

      const refund = await refundRepo.findOne({
        where: { id: refundId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!refund || refund.status !== RefundStatus.PROCESSING) {
        throw new BadRequestException(
          'Only processing refunds can be completed.',
        );
      }

      const oldStatus = refund.status;
      refund.status = RefundStatus.SUCCEEDED;
      refund.processedAt = new Date();
      refund.transactionReference = dto.transactionReference ?? null;

      const saved = await refundRepo.save(refund);

      await historyRepo.save(
        historyRepo.create({
          refundId,
          oldStatus,
          newStatus: RefundStatus.SUCCEEDED,
          changedBy: actorUserId,
          reason: dto.reason ?? 'Refund completed.',
        }),
      );

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'refund.succeeded',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: saved.id,
          description: `Refund ${saved.refundNumber} completed for payment ${payment.paymentNumber}.`,
          oldValues: { status: oldStatus },
          newValues: {
            status: saved.status,
            processedAt: saved.processedAt,
            transactionReference: saved.transactionReference,
          },
          metadata: {
            paymentNumber: payment.paymentNumber,
            enrollmentNumber: enrollment?.enrollmentNumber ?? null,
            membershipNumber: membership?.membershipNumber ?? null,
            subscriptionNumber: subscription?.subscriptionNumber ?? null,
            reason: dto.reason ?? null,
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

      return saved;
    });
  }

  private async changeStatus(
    refundId: string,
    newStatus: RefundStatus,
    actorUserId: string,
    reason: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<PaymentRefund> {
    return this.dataSource.transaction(async (manager) => {
      const refundRepo = manager.getRepository(PaymentRefund);
      const historyRepo = manager.getRepository(
        PaymentRefundStatusHistory,
      );

      const refund = await refundRepo.findOne({
        where: { id: refundId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!refund) {
        throw new NotFoundException('Refund not found.');
      }

      const allowed: Record<RefundStatus, RefundStatus[]> = {
        [RefundStatus.PENDING]: [
          RefundStatus.APPROVED,
          RefundStatus.REJECTED,
        ],
        [RefundStatus.APPROVED]: [
          RefundStatus.PROCESSING,
          RefundStatus.REJECTED,
        ],
        [RefundStatus.PROCESSING]: [
          RefundStatus.FAILED,
        ],
        [RefundStatus.SUCCEEDED]: [],
        [RefundStatus.REJECTED]: [],
        [RefundStatus.FAILED]: [],
      };

      if (!allowed[refund.status].includes(newStatus)) {
        throw new BadRequestException(
          `Cannot change refund from ${refund.status} to ${newStatus}.`,
        );
      }

      if (newStatus === RefundStatus.APPROVED) {
        await this.assertDifferentApprover(refund, actorUserId);
      }

      const oldStatus = refund.status;
      refund.status = newStatus;

      if (newStatus === RefundStatus.APPROVED) {
        refund.approvedBy = actorUserId;
      }

      const saved = await refundRepo.save(refund);

      await historyRepo.save(
        historyRepo.create({
          refundId,
          oldStatus,
          newStatus,
          changedBy: actorUserId,
          reason,
        }),
      );

      const action =
        newStatus === RefundStatus.APPROVED
          ? 'refund.approved'
          : newStatus === RefundStatus.REJECTED
            ? 'refund.rejected'
            : 'refund.processing';

      await this.auditLogsService.record(
        {
          actorUserId,
          action,
          entityType: AUDIT_ENTITY_TYPE,
          entityId: saved.id,
          description: `Refund ${saved.refundNumber} changed from ${oldStatus} to ${newStatus}.`,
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
}
