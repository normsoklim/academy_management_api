import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';

import { Enrollment } from '../enrollments/entities/enrollment.entity.js';
import { EnrollmentStatus } from '../enrollments/enums/enrollment-status.enum.js';
import { Student } from '../students/entities/student.entity.js';
import { StudentMembership } from '../memberships/entities/student-membership.entity.js';
import { Subscription } from '../subscriptions/entities/subscription.entity.js';
import { SubscriptionBillingCycle } from '../subscriptions/entities/subscription-billing-cycle.entity.js';
import { getAcademyToday } from '../batches/utils/academy-date.util.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { DataScopeService } from '../permissions/data-scope.service.js';
import { DataScope } from '../permissions/enums/data-scope.enum.js';
import type { AuditRequestInfo } from '../../common/request-info.js';
import {
  InvoicePdfData,
  PdfService,
} from '../../common/documents/pdf.service.js';

import { CreateInvoiceDto } from './dto/create-invoice.dto.js';
import { QueryInvoiceDto } from './dto/query-invoice.dto.js';
import { VoidInvoiceDto } from './dto/void-invoice.dto.js';
import { Invoice } from './entities/invoice.entity.js';
import { InvoiceItem } from './entities/invoice-item.entity.js';
import { InvoiceStatusHistory } from './entities/invoice-status-history.entity.js';
import { InvoiceStatus } from './enums/invoice-status.enum.js';

/** PostgreSQL error code for a unique-constraint violation. */
const UNIQUE_VIOLATION = '23505';

const AUDIT_ENTITY_TYPE = 'INVOICE';

const BILLABLE_ENROLLMENT_STATUSES = [
  EnrollmentStatus.CONFIRMED,
  EnrollmentStatus.ACTIVE,
  EnrollmentStatus.COMPLETED,
];

/** Initial policy: subscription invoices are due 3 days after issue. */
const SUBSCRIPTION_INVOICE_DUE_DAYS = 3;

export type InvoiceResponse = Invoice & {
  paidAmount: string;
  refundedAmount: string;
  outstandingAmount: string;
  isOverdue: boolean;
};

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === UNIQUE_VIOLATION
  );
}

@Injectable()
export class InvoicesService {
  constructor(
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly auditLogsService: AuditLogsService,
    private readonly dataScopeService: DataScopeService,
    private readonly pdfService: PdfService,
  ) {}

  private toCents(value: string): bigint {
    if (!/^\d+(\.\d{1,2})?$/.test(value)) {
      throw new BadRequestException('Invalid monetary amount.');
    }

    const [whole, decimal = ''] = value.split('.');

    return BigInt(whole) * 100n + BigInt(decimal.padEnd(2, '0'));
  }

  private fromCents(value: bigint): string {
    const negative = value < 0n;
    const absolute = negative ? -value : value;
    const whole = absolute / 100n;
    const decimal = (absolute % 100n).toString().padStart(2, '0');

    return `${negative ? '-' : ''}${whole}.${decimal}`;
  }

  private addDays(dateString: string, days: number): string {
    const [year, month, day] = dateString.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));

    date.setUTCDate(date.getUTCDate() + days);

    return date.toISOString().slice(0, 10);
  }

  private async generateInvoiceNumber(
    manager: EntityManager,
  ): Promise<string> {
    const result: Array<{ sequence: string }> = await manager.query(
      `SELECT nextval('invoice_number_seq') AS sequence`,
    );

    const sequence = Number(result[0]?.sequence);

    if (!Number.isInteger(sequence) || sequence <= 0) {
      throw new Error('Failed to generate an invoice number.');
    }

    const year = getAcademyToday().slice(0, 4);

    return `INV-${year}-${String(sequence).padStart(6, '0')}`;
  }

  private async getBalances(
    manager: EntityManager,
    invoices: Invoice[],
  ): Promise<
    Map<
      string,
      {
        paidAmount: string;
        refundedAmount: string;
        outstandingAmount: string;
        isOverdue: boolean;
      }
    >
  > {
    const balances = new Map<
      string,
      {
        paidAmount: string;
        refundedAmount: string;
        outstandingAmount: string;
        isOverdue: boolean;
      }
    >();

    if (invoices.length === 0) {
      return balances;
    }

    const invoiceIds = invoices.map((invoice) => invoice.id);

    const placeholders = invoiceIds
      .map((_, index) => `$${index + 1}`)
      .join(', ');

    const paidRows: Array<{
      invoice_id: string;
      paid_amount: string;
    }> = await manager.query(
      `
        SELECT invoice_id, COALESCE(SUM(amount), 0)::text AS paid_amount
        FROM payments
        WHERE invoice_id IN (${placeholders})
          AND status = 'succeeded'
          AND deleted_at IS NULL
        GROUP BY invoice_id
      `,
      invoiceIds,
    );

    const refundRows: Array<{
      invoice_id: string;
      refunded_amount: string;
    }> = await manager.query(
      `
        SELECT p.invoice_id, COALESCE(SUM(r.amount), 0)::text AS refunded_amount
        FROM payment_refunds r
        INNER JOIN payments p ON p.id = r.payment_id
        WHERE p.invoice_id IN (${placeholders})
          AND p.deleted_at IS NULL
          AND r.status = 'succeeded'
        GROUP BY p.invoice_id
      `,
      invoiceIds,
    );

    const paidByInvoice = new Map(
      paidRows.map((row) => [row.invoice_id, row.paid_amount]),
    );
    const refundedByInvoice = new Map(
      refundRows.map((row) => [row.invoice_id, row.refunded_amount]),
    );

    const today = getAcademyToday();

    for (const invoice of invoices) {
      const paid = this.toCents(
        paidByInvoice.get(invoice.id) ?? '0',
      );
      const refunded = this.toCents(
        refundedByInvoice.get(invoice.id) ?? '0',
      );
      const total = this.toCents(invoice.totalAmount);
      const outstanding = total - paid + refunded;

      balances.set(invoice.id, {
        paidAmount: this.fromCents(paid),
        refundedAmount: this.fromCents(refunded),
        outstandingAmount: this.fromCents(outstanding),
        isOverdue:
          invoice.dueDate !== null &&
          invoice.dueDate < today &&
          outstanding > 0n &&
          invoice.status !== InvoiceStatus.VOID &&
          invoice.status !== InvoiceStatus.DRAFT,
      });
    }

    return balances;
  }

  private async withFinancials(
    manager: EntityManager,
    invoices: Invoice[],
  ): Promise<InvoiceResponse[]> {
    const balances = await this.getBalances(manager, invoices);

    return invoices.map((invoice) => {
      const balance = balances.get(invoice.id) ?? {
        paidAmount: '0.00',
        refundedAmount: '0.00',
        outstandingAmount: invoice.totalAmount,
        isOverdue: false,
      };

      return {
        ...invoice,
        ...balance,
      };
    });
  }

  private async assertListScope(
    actorUserId: string,
    permissionCode: string,
  ): Promise<DataScope> {
    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      permissionCode,
    );

    // Financial records are never scoped by batch assignment. A role with
    // ASSIGNED scope must not inherit access to invoices.
    if (scope === DataScope.ASSIGNED) {
      throw new ForbiddenException(
        'You do not have access to invoices.',
      );
    }

    return scope;
  }

  private async assertRecordScope(
    actorUserId: string,
    permissionCode: string,
    invoice: Invoice,
    studentUserId?: string | null,
  ): Promise<void> {
    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      permissionCode,
    );

    if (scope === DataScope.ALL) {
      return;
    }

    if (scope === DataScope.OWN) {
      const ownerUserId =
        studentUserId ??
        invoice.student?.userId ??
        invoice.enrollment?.student?.userId ??
        null;

      if (ownerUserId && ownerUserId === actorUserId) {
        return;
      }

      throw new ForbiddenException(
        'You do not have access to this invoice.',
      );
    }

    throw new ForbiddenException(
      'You do not have access to this invoice.',
    );
  }

  async create(
    dto: CreateInvoiceDto,
    userId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<InvoiceResponse> {
    const billingPurpose =
      dto.billingPurpose === undefined
        ? 'enrollment_fee'
        : dto.billingPurpose.trim();

    if (!billingPurpose) {
      throw new BadRequestException(
        'Billing purpose cannot be empty.',
      );
    }

    const dueDate = dto.dueDate ? dto.dueDate.slice(0, 10) : null;

    try {
      return await this.dataSource.transaction(async (manager) => {
        const enrollmentRepo = manager.getRepository(Enrollment);
        const invoiceRepo = manager.getRepository(Invoice);
        const itemRepo = manager.getRepository(InvoiceItem);
        const historyRepo = manager.getRepository(InvoiceStatusHistory);
        const studentRepo = manager.getRepository(Student);

        // Lock the enrollment row without relations: TypeORM would otherwise
        // apply FOR UPDATE to the outer-joined student table.
        const enrollment = await enrollmentRepo.findOne({
          where: { id: dto.enrollmentId },
          lock: { mode: 'pessimistic_write' },
        });

        if (!enrollment) {
          throw new NotFoundException('Enrollment not found.');
        }

        if (enrollment.status === EnrollmentStatus.CANCELLED) {
          throw new BadRequestException(
            'Cannot create an invoice for a cancelled enrollment.',
          );
        }

        if (!BILLABLE_ENROLLMENT_STATUSES.includes(enrollment.status)) {
          throw new BadRequestException(
            'Enrollment must be confirmed before an invoice can be created.',
          );
        }

        const student = await studentRepo.findOne({
          where: { id: enrollment.studentId },
        });

        if (!student) {
          throw new NotFoundException('Student not found.');
        }

        const createScope = await this.dataScopeService.requireScope(
          userId,
          'invoices.create',
        );

        if (
          createScope !== DataScope.ALL &&
          !(
            createScope === DataScope.OWN &&
            student.userId !== null &&
            student.userId === userId
          )
        ) {
          throw new ForbiddenException(
            'You do not have access to create this invoice.',
          );
        }

        const existingInvoice = await invoiceRepo.findOne({
          where: {
            enrollmentId: enrollment.id,
            billingPurpose,
          },
          withDeleted: true,
        });

        if (existingInvoice) {
          throw new ConflictException(
            'An invoice already exists for this enrollment and billing purpose.',
          );
        }

        if (
          enrollment.currency !== 'USD' &&
          enrollment.currency !== 'KHR'
        ) {
          throw new BadRequestException(
            'Unsupported invoice currency.',
          );
        }

        // Use the agreed enrollment price, never a price submitted by the
        // client. The invoice preserves the original price and discount.
        const baseCents = this.toCents(enrollment.basePrice);
        const discountCents = this.toCents(enrollment.discountAmount);
        const totalCents = this.toCents(enrollment.finalPrice);

        if (totalCents <= 0n) {
          throw new BadRequestException(
            'Invoice amount must be greater than zero.',
          );
        }

        if (baseCents - discountCents !== totalCents) {
          throw new BadRequestException(
            'Enrollment pricing is inconsistent.',
          );
        }

        const invoiceDate = getAcademyToday();

        if (dueDate !== null && dueDate < invoiceDate) {
          throw new BadRequestException(
            'Due date cannot be before the invoice date.',
          );
        }

        const studentName = [
          student.firstName,
          student.lastName,
        ]
          .filter(Boolean)
          .join(' ');

        const invoice = invoiceRepo.create({
          invoiceNumber: await this.generateInvoiceNumber(manager),
          enrollmentId: enrollment.id,
          studentId: student.id,
          billingPurpose,
          status: InvoiceStatus.ISSUED,
          billToName: studentName,
          billToEmail: student.email ?? null,
          billToPhone: student.phone ?? null,
          invoiceDate,
          dueDate,
          currency: enrollment.currency,
          subtotal: this.fromCents(baseCents),
          discountAmount: this.fromCents(discountCents),
          taxAmount: '0.00',
          totalAmount: this.fromCents(totalCents),
          notes: dto.notes ?? null,
          createdBy: userId,
          issuedAt: new Date(),
        });

        const savedInvoice = await invoiceRepo.save(invoice);

        const item = itemRepo.create({
          invoiceId: savedInvoice.id,
          description: 'Course enrollment fee',
          quantity: '1',
          unitPrice: this.fromCents(baseCents),
          discountAmount: '0.00',
          taxAmount: '0.00',
          lineTotal: this.fromCents(baseCents),
        });

        await itemRepo.save(item);

        await historyRepo.save(
          historyRepo.create({
            invoiceId: savedInvoice.id,
            oldStatus: null,
            newStatus: InvoiceStatus.ISSUED,
            changedBy: userId,
            reason: 'Invoice created and issued.',
          }),
        );

        const auditSnapshot = {
          invoiceNumber: savedInvoice.invoiceNumber,
          enrollmentId: savedInvoice.enrollmentId,
          billingPurpose: savedInvoice.billingPurpose,
          status: savedInvoice.status,
          subtotal: savedInvoice.subtotal,
          discountAmount: savedInvoice.discountAmount,
          taxAmount: savedInvoice.taxAmount,
          totalAmount: savedInvoice.totalAmount,
          currency: savedInvoice.currency,
          dueDate: savedInvoice.dueDate,
        };

        await this.auditLogsService.record(
          {
            actorUserId: userId,
            action: 'invoice.created',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: savedInvoice.id,
            description: `Invoice ${savedInvoice.invoiceNumber} created for enrollment ${enrollment.enrollmentNumber}.`,
            newValues: auditSnapshot,
            metadata: {
              enrollmentNumber: enrollment.enrollmentNumber,
            },
            ...requestInfo,
          },
          manager,
        );

        await this.auditLogsService.record(
          {
            actorUserId: userId,
            action: 'invoice.issued',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: savedInvoice.id,
            description: `Invoice ${savedInvoice.invoiceNumber} issued.`,
            oldValues: { status: InvoiceStatus.DRAFT },
            newValues: { status: InvoiceStatus.ISSUED },
            ...requestInfo,
          },
          manager,
        );

        const loaded = await invoiceRepo.findOneOrFail({
          where: { id: savedInvoice.id },
          relations: {
            items: true,
            statusHistory: true,
            enrollment: {
              student: true,
              batch: { course: true },
            },
          },
        });

        const [withFinancials] = await this.withFinancials(
          manager,
          [loaded],
        );

        return withFinancials;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'An invoice already exists for this enrollment and billing purpose.',
        );
      }

      throw error;
    }
  }

  /**
   * Creates and issues the invoice for a membership purchase inside the
   * caller's transaction. The membership is the billing subject; enrollmentId
   * stays null so the database check constraint keeps exactly one subject.
   */
  async createMembershipInvoice(
    manager: EntityManager,
    input: {
      student: Student;
      membership: StudentMembership;
      createdBy: string;
      notes?: string | null;
      requestInfo?: AuditRequestInfo;
    },
  ): Promise<Invoice> {
    const { student, membership, createdBy } = input;
    const currency = membership.currency.toUpperCase();

    if (!['USD', 'KHR'].includes(currency)) {
      throw new BadRequestException('Unsupported invoice currency.');
    }

    const totalCents = this.toCents(membership.price);

    if (totalCents <= 0n) {
      throw new BadRequestException(
        'Invoice amount must be greater than zero.',
      );
    }

    const invoiceRepo = manager.getRepository(Invoice);
    const itemRepo = manager.getRepository(InvoiceItem);
    const historyRepo = manager.getRepository(InvoiceStatusHistory);

    const studentName = [student.firstName, student.lastName]
      .filter(Boolean)
      .join(' ');

    const invoice = invoiceRepo.create({
      invoiceNumber: await this.generateInvoiceNumber(manager),
      enrollmentId: null,
      studentId: student.id,
      studentMembershipId: membership.id,
      billingPurpose: 'membership_fee',
      status: InvoiceStatus.ISSUED,
      billToName: studentName,
      billToEmail: student.email ?? null,
      billToPhone: student.phone ?? null,
      invoiceDate: getAcademyToday(),
      dueDate: null,
      currency,
      subtotal: this.fromCents(totalCents),
      discountAmount: '0.00',
      taxAmount: '0.00',
      totalAmount: this.fromCents(totalCents),
      notes: input.notes ?? null,
      createdBy,
      issuedAt: new Date(),
    });

    const saved = await invoiceRepo.save(invoice);

    await itemRepo.save(
      itemRepo.create({
        invoiceId: saved.id,
        description: `Membership fee - ${membership.planName}`.slice(
          0,
          255,
        ),
        quantity: '1',
        unitPrice: this.fromCents(totalCents),
        discountAmount: '0.00',
        taxAmount: '0.00',
        lineTotal: this.fromCents(totalCents),
      }),
    );

    await historyRepo.save(
      historyRepo.create({
        invoiceId: saved.id,
        oldStatus: null,
        newStatus: InvoiceStatus.ISSUED,
        changedBy: createdBy,
        reason: 'Membership invoice created and issued.',
      }),
    );

    await this.auditLogsService.record(
      {
        actorUserId: createdBy,
        action: 'invoice.created',
        entityType: AUDIT_ENTITY_TYPE,
        entityId: saved.id,
        description: `Invoice ${saved.invoiceNumber} created for membership ${membership.membershipNumber}.`,
        newValues: {
          invoiceNumber: saved.invoiceNumber,
          studentMembershipId: saved.studentMembershipId,
          billingPurpose: saved.billingPurpose,
          status: saved.status,
          totalAmount: saved.totalAmount,
          currency: saved.currency,
        },
        metadata: {
          membershipId: membership.id,
          membershipNumber: membership.membershipNumber,
        },
        ...(input.requestInfo ?? {}),
      },
      manager,
    );

    return saved;
  }

  /**
   * Creates and issues the invoice for one subscription billing cycle inside
   * the caller's transaction. The subscription is the billing subject;
   * enrollmentId and studentMembershipId stay null so the database check
   * constraint keeps exactly one subject.
   */
  async createSubscriptionInvoice(
    manager: EntityManager,
    input: {
      student: Student;
      subscription: Subscription;
      billingCycle: SubscriptionBillingCycle;
      createdBy: string | null;
      notes?: string | null;
      requestInfo?: AuditRequestInfo;
    },
  ): Promise<Invoice> {
    const { student, subscription, billingCycle, createdBy } = input;
    const currency = subscription.currency.toUpperCase();

    if (!['USD', 'KHR'].includes(currency)) {
      throw new BadRequestException('Unsupported invoice currency.');
    }

    if (
      !(billingCycle.periodStart instanceof Date) ||
      !(billingCycle.periodEnd instanceof Date) ||
      billingCycle.periodEnd.getTime() <= billingCycle.periodStart.getTime()
    ) {
      throw new BadRequestException(
        'Billing period end must be after billing period start.',
      );
    }

    const totalCents = this.toCents(subscription.price);

    if (totalCents <= 0n) {
      throw new BadRequestException(
        'Invoice amount must be greater than zero.',
      );
    }

    const invoiceRepo = manager.getRepository(Invoice);
    const itemRepo = manager.getRepository(InvoiceItem);
    const historyRepo = manager.getRepository(InvoiceStatusHistory);

    const studentName = [student.firstName, student.lastName]
      .filter(Boolean)
      .join(' ');

    const invoiceDate = getAcademyToday();
    const dueDate = this.addDays(
      invoiceDate,
      SUBSCRIPTION_INVOICE_DUE_DAYS,
    );

    const invoice = invoiceRepo.create({
      invoiceNumber: await this.generateInvoiceNumber(manager),
      enrollmentId: null,
      studentId: student.id,
      studentMembershipId: null,
      subscriptionId: subscription.id,
      billingPeriodStart: billingCycle.periodStart,
      billingPeriodEnd: billingCycle.periodEnd,
      billingPurpose: 'subscription_fee',
      status: InvoiceStatus.ISSUED,
      billToName: studentName,
      billToEmail: student.email ?? null,
      billToPhone: student.phone ?? null,
      invoiceDate,
      dueDate,
      currency,
      subtotal: this.fromCents(totalCents),
      discountAmount: '0.00',
      taxAmount: '0.00',
      totalAmount: this.fromCents(totalCents),
      notes: input.notes ?? null,
      createdBy,
      issuedAt: new Date(),
    });

    const saved = await invoiceRepo.save(invoice);

    await itemRepo.save(
      itemRepo.create({
        invoiceId: saved.id,
        description: `Subscription fee - ${subscription.planName}`.slice(
          0,
          255,
        ),
        quantity: '1',
        unitPrice: this.fromCents(totalCents),
        discountAmount: '0.00',
        taxAmount: '0.00',
        lineTotal: this.fromCents(totalCents),
      }),
    );

    await historyRepo.save(
      historyRepo.create({
        invoiceId: saved.id,
        oldStatus: null,
        newStatus: InvoiceStatus.ISSUED,
        changedBy: createdBy,
        reason: 'Subscription invoice created and issued.',
      }),
    );

    await this.auditLogsService.record(
      {
        actorUserId: createdBy,
        action: 'invoice.created',
        entityType: AUDIT_ENTITY_TYPE,
        entityId: saved.id,
        description: `Invoice ${saved.invoiceNumber} created for subscription ${subscription.subscriptionNumber}.`,
        newValues: {
          invoiceNumber: saved.invoiceNumber,
          subscriptionId: saved.subscriptionId,
          billingPeriodStart: saved.billingPeriodStart,
          billingPeriodEnd: saved.billingPeriodEnd,
          billingPurpose: saved.billingPurpose,
          status: saved.status,
          totalAmount: saved.totalAmount,
          currency: saved.currency,
        },
        metadata: {
          subscriptionId: subscription.id,
          subscriptionNumber: subscription.subscriptionNumber,
          billingCycleId: billingCycle.id,
        },
        ...(input.requestInfo ?? {}),
      },
      manager,
    );

    return saved;
  }

  async findAll(
    query: QueryInvoiceDto,
    actorUserId: string,
  ): Promise<{
    data: InvoiceResponse[];
    pagination: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    };
  }> {
    const scope = await this.assertListScope(
      actorUserId,
      'invoices.read',
    );

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const queryBuilder = this.dataSource
      .getRepository(Invoice)
      .createQueryBuilder('invoice')
      .leftJoinAndSelect('invoice.items', 'items')
      .leftJoinAndSelect('invoice.enrollment', 'enrollment')
      .leftJoinAndSelect('enrollment.student', 'enrollmentStudent')
      .leftJoinAndSelect('enrollment.batch', 'batch')
      .leftJoinAndSelect('batch.course', 'course')
      .leftJoinAndSelect('invoice.student', 'billingStudent')
      .leftJoinAndSelect(
        'invoice.studentMembership',
        'studentMembership',
      )
      .leftJoinAndSelect('invoice.subscription', 'subscription')
      .leftJoinAndSelect('subscription.plan', 'subscriptionPlan')
      .where('invoice.deletedAt IS NULL');

    if (scope === DataScope.OWN) {
      queryBuilder.andWhere(
        '(billingStudent.userId = :actorUserId OR enrollmentStudent.userId = :actorUserId)',
        { actorUserId },
      );
    }

    if (query.status) {
      queryBuilder.andWhere('invoice.status = :status', {
        status: query.status,
      });
    }

    if (query.enrollmentId) {
      queryBuilder.andWhere('invoice.enrollmentId = :enrollmentId', {
        enrollmentId: query.enrollmentId,
      });
    }

    if (query.studentId) {
      queryBuilder.andWhere(
        '(invoice.studentId = :studentId OR enrollment.studentId = :studentId)',
        { studentId: query.studentId },
      );
    }

    if (query.studentMembershipId) {
      queryBuilder.andWhere(
        'invoice.studentMembershipId = :studentMembershipId',
        { studentMembershipId: query.studentMembershipId },
      );
    }

    if (query.subscriptionId) {
      queryBuilder.andWhere('invoice.subscriptionId = :subscriptionId', {
        subscriptionId: query.subscriptionId,
      });
    }

    if (query.dateFrom) {
      queryBuilder.andWhere('invoice.invoiceDate >= :dateFrom', {
        dateFrom: query.dateFrom.slice(0, 10),
      });
    }

    if (query.dateTo) {
      queryBuilder.andWhere('invoice.invoiceDate <= :dateTo', {
        dateTo: query.dateTo.slice(0, 10),
      });
    }

    const [invoices, total] = await queryBuilder
      .orderBy('invoice.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    const data = await this.withFinancials(
      this.dataSource.manager,
      invoices,
    );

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
    invoiceId: string,
    actorUserId: string,
  ): Promise<InvoiceResponse> {
    const invoice = await this.dataSource
      .getRepository(Invoice)
      .findOne({
        where: { id: invoiceId },
        relations: {
          items: true,
          statusHistory: true,
          enrollment: {
            student: true,
            batch: { course: true },
          },
          student: true,
          studentMembership: {
            plan: true,
          },
          subscription: {
            plan: true,
          },
        },
      });

    if (!invoice) {
      throw new NotFoundException('Invoice not found.');
    }

    await this.assertRecordScope(
      actorUserId,
      'invoices.read',
      invoice,
    );

    const [withFinancials] = await this.withFinancials(
      this.dataSource.manager,
      [invoice],
    );

    return withFinancials;
  }

  async void(
    invoiceId: string,
    dto: VoidInvoiceDto,
    userId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Invoice> {
    const reason = dto.reason.trim();

    if (reason.length < 5) {
      throw new BadRequestException(
        'Void reason must be at least 5 characters.',
      );
    }

    return this.dataSource.transaction(async (manager) => {
      const invoiceRepo = manager.getRepository(Invoice);
      const enrollmentRepo = manager.getRepository(Enrollment);
      const membershipRepo = manager.getRepository(StudentMembership);
      const studentRepo = manager.getRepository(Student);
      const historyRepo = manager.getRepository(InvoiceStatusHistory);

      const initial = await invoiceRepo.findOne({
        where: { id: invoiceId },
      });

      if (!initial) {
        throw new NotFoundException('Invoice not found.');
      }

      // Lock order: billing subject first, then invoice.
      let ownerStudentId: string | null = initial.studentId ?? null;

      if (initial.enrollmentId) {
        const enrollment = await enrollmentRepo.findOne({
          where: { id: initial.enrollmentId },
          lock: { mode: 'pessimistic_write' },
        });

        if (!enrollment) {
          throw new NotFoundException('Enrollment not found.');
        }

        ownerStudentId = enrollment.studentId;
      } else if (initial.studentMembershipId) {
        const membership = await membershipRepo.findOne({
          where: { id: initial.studentMembershipId },
          lock: { mode: 'pessimistic_write' },
        });

        if (!membership) {
          throw new NotFoundException('Membership not found.');
        }

        ownerStudentId = membership.studentId;
      } else if (initial.subscriptionId) {
        const subscription = await manager
          .getRepository(Subscription)
          .findOne({
            where: { id: initial.subscriptionId },
            lock: { mode: 'pessimistic_write' },
          });

        if (!subscription) {
          throw new NotFoundException('Subscription not found.');
        }

        // Keep the global lock order: subscription, billing cycle, invoice.
        await manager.getRepository(SubscriptionBillingCycle).findOne({
          where: { invoiceId: initial.id },
          lock: { mode: 'pessimistic_write' },
        });

        ownerStudentId = subscription.studentId;
      } else {
        throw new BadRequestException(
          'Invoice has no billing subject.',
        );
      }

      const student = ownerStudentId
        ? await studentRepo.findOne({ where: { id: ownerStudentId } })
        : null;

      await this.assertRecordScope(
        userId,
        'invoices.void',
        initial,
        student?.userId ?? null,
      );

      const invoice = await invoiceRepo.findOne({
        where: { id: invoiceId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!invoice) {
        throw new NotFoundException('Invoice not found.');
      }

      if (
        invoice.status === InvoiceStatus.PAID ||
        invoice.status === InvoiceStatus.VOID
      ) {
        throw new BadRequestException(
          'This invoice cannot be voided.',
        );
      }

      // A pending, processing or successful payment must not be left
      // attached to an invoice that is being voided.
      const paymentCheck: Array<{ count: number }> = await manager.query(
        `SELECT COUNT(*)::int AS count
         FROM payments
         WHERE invoice_id = $1
           AND deleted_at IS NULL
           AND status IN ('pending', 'processing', 'succeeded')`,
        [invoice.id],
      );

      if ((paymentCheck[0]?.count ?? 0) > 0) {
        throw new BadRequestException(
          'Resolve or cancel associated payments before voiding this invoice.',
        );
      }

      const oldStatus = invoice.status;

      invoice.status = InvoiceStatus.VOID;
      invoice.voidedAt = new Date();
      invoice.voidedBy = userId;
      invoice.voidReason = reason;

      await invoiceRepo.save(invoice);

      await historyRepo.save(
        historyRepo.create({
          invoiceId: invoice.id,
          oldStatus,
          newStatus: InvoiceStatus.VOID,
          changedBy: userId,
          reason,
        }),
      );

      await this.auditLogsService.record(
        {
          actorUserId: userId,
          action: 'invoice.voided',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: invoice.id,
          description: `Invoice ${invoice.invoiceNumber} voided.`,
          oldValues: { status: oldStatus },
          newValues: {
            status: invoice.status,
            voidedAt: invoice.voidedAt,
            voidedBy: invoice.voidedBy,
            voidReason: invoice.voidReason,
          },
          metadata: { reason },
          ...requestInfo,
        },
        manager,
      );

      return invoice;
    });
  }

  /**
   * Recalculates the invoice status from successful payments and successful
   * refunds. Must be called inside the transaction that changed the financial
   * state so history and balance can never diverge.
   */
  async recalculateStatus(
    manager: EntityManager,
    invoiceId: string,
    changedBy: string | null,
    requestInfo: AuditRequestInfo = {},
  ): Promise<void> {
    const invoiceRepo = manager.getRepository(Invoice);
    const historyRepo = manager.getRepository(InvoiceStatusHistory);

    const invoice = await invoiceRepo.findOne({
      where: { id: invoiceId },
      lock: { mode: 'pessimistic_write' },
    });

    if (!invoice || invoice.status === InvoiceStatus.VOID) {
      return;
    }

    const result: Array<{ paid_amount: string }> = await manager.query(
      `
      SELECT
        COALESCE(
          SUM(amount) FILTER (WHERE status = 'succeeded'),
          0
        )::text AS paid_amount
      FROM payments
      WHERE invoice_id = $1
        AND deleted_at IS NULL
      `,
      [invoiceId],
    );

    const refundResult: Array<{ refunded_amount: string }> =
      await manager.query(
        `
        SELECT
          COALESCE(SUM(r.amount), 0)::text AS refunded_amount
        FROM payment_refunds r
        INNER JOIN payments p ON p.id = r.payment_id
        WHERE p.invoice_id = $1
          AND r.status = 'succeeded'
        `,
        [invoiceId],
      );

    const total = this.toCents(invoice.totalAmount);
    const paid = this.toCents(
      String(result[0]?.paid_amount ?? '0'),
    );
    const refunded = this.toCents(
      String(refundResult[0]?.refunded_amount ?? '0'),
    );

    const outstanding = total - paid + refunded;

    let nextStatus: InvoiceStatus;

    if (outstanding <= 0n) {
      nextStatus = InvoiceStatus.PAID;
    } else if (paid > refunded) {
      nextStatus = InvoiceStatus.PARTIALLY_PAID;
    } else {
      nextStatus = InvoiceStatus.ISSUED;
    }

    if (invoice.status === nextStatus) {
      return;
    }

    const oldStatus = invoice.status;

    invoice.status = nextStatus;

    await invoiceRepo.save(invoice);

    await historyRepo.save(
      historyRepo.create({
        invoiceId,
        oldStatus,
        newStatus: nextStatus,
        changedBy,
        reason:
          'Invoice status recalculated after a payment or refund.',
      }),
    );

    await this.auditLogsService.record(
      {
        actorUserId: changedBy,
        action: 'invoice.status_changed',
        entityType: AUDIT_ENTITY_TYPE,
        entityId: invoiceId,
        description: `Invoice ${invoice.invoiceNumber} changed from ${oldStatus} to ${nextStatus}.`,
        oldValues: { status: oldStatus },
        newValues: { status: nextStatus },
        metadata: {
          paidAmount: this.fromCents(paid),
          refundedAmount: this.fromCents(refunded),
          outstandingAmount: this.fromCents(outstanding),
        },
        ...requestInfo,
      },
      manager,
    );
  }

  async getPdf(
    invoiceId: string,
    actorUserId: string,
  ): Promise<{ buffer: Buffer; filename: string }> {
    const invoice = await this.findOne(invoiceId, actorUserId);

    const data: InvoicePdfData = {
      invoiceNumber: invoice.invoiceNumber,
      status: invoice.status,
      invoiceDate: invoice.invoiceDate,
      dueDate: invoice.dueDate,
      currency: invoice.currency,
      billToName: invoice.billToName,
      billToEmail: invoice.billToEmail,
      billToPhone: invoice.billToPhone,
      notes: invoice.notes,
      enrollmentNumber:
        invoice.enrollment?.enrollmentNumber ?? null,
      courseName:
        invoice.enrollment?.batch?.course?.title ?? null,
      batchName: invoice.enrollment?.batch?.name ?? null,
      membershipNumber:
        invoice.studentMembership?.membershipNumber ?? null,
      membershipPlanName:
        invoice.studentMembership?.planName ?? null,
      subscriptionNumber:
        invoice.subscription?.subscriptionNumber ?? null,
      subscriptionPlanName:
        invoice.subscription?.planName ?? null,
      items: (invoice.items ?? []).map((item) => ({
        description: item.description,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        discountAmount: item.discountAmount,
        taxAmount: item.taxAmount,
        lineTotal: item.lineTotal,
      })),
      subtotal: invoice.subtotal,
      discountAmount: invoice.discountAmount,
      taxAmount: invoice.taxAmount,
      totalAmount: invoice.totalAmount,
      paidAmount: invoice.paidAmount,
      refundedAmount: invoice.refundedAmount,
      outstandingAmount: invoice.outstandingAmount,
      isOverdue: invoice.isOverdue,
    };

    const buffer = await this.pdfService.generateInvoicePdf(data);

    await this.pdfService.storeDocument(
      `invoices/${invoice.id}.pdf`,
      buffer,
    );

    return {
      buffer,
      filename: `${invoice.invoiceNumber}.pdf`,
    };
  }
}
