import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import type { DataSource, EntityManager } from 'typeorm';

import { InvoicesService } from './invoices.service.js';
import { Invoice } from './entities/invoice.entity.js';
import { InvoiceItem } from './entities/invoice-item.entity.js';
import { InvoiceStatusHistory } from './entities/invoice-status-history.entity.js';
import { InvoiceStatus } from './enums/invoice-status.enum.js';
import { Enrollment } from '../enrollments/entities/enrollment.entity.js';
import { EnrollmentStatus } from '../enrollments/enums/enrollment-status.enum.js';
import { Student } from '../students/entities/student.entity.js';
import { StudentMembership } from '../memberships/entities/student-membership.entity.js';
import { MembershipStatus } from '../memberships/enums/membership-status.enum.js';
import { MembershipDuration } from '../memberships/enums/membership-duration.enum.js';
import { Subscription } from '../subscriptions/entities/subscription.entity.js';
import { SubscriptionBillingCycle } from '../subscriptions/entities/subscription-billing-cycle.entity.js';
import { SubscriptionStatus } from '../subscriptions/enums/subscription-status.enum.js';
import { BillingInterval } from '../subscriptions/enums/billing-interval.enum.js';
import { BillingCycleStatus } from '../subscriptions/enums/billing-cycle-status.enum.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { DataScopeService } from '../permissions/data-scope.service.js';
import { DataScope } from '../permissions/enums/data-scope.enum.js';
import { PdfService } from '../../common/documents/pdf.service.js';

const INVOICE_ID = '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e50101';
const ENROLLMENT_ID = '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e50102';
const STUDENT_ID = '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e50103';
const ACTOR_ID = '00000000-0000-4000-8000-000000000099';
const STUDENT_USER_ID = '00000000-0000-4000-8000-0000000000aa';

function buildEnrollment(overrides: Partial<Enrollment> = {}): Enrollment {
  return {
    id: ENROLLMENT_ID,
    enrollmentNumber: 'ENR-2026-000001',
    studentId: STUDENT_ID,
    batchId: 'batch-1',
    status: EnrollmentStatus.CONFIRMED,
    enrollmentDate: '2026-12-17',
    basePrice: '200.00',
    discountAmount: '50.00',
    finalPrice: '150.00',
    currency: 'USD',
    ...overrides,
  } as Enrollment;
}

function buildStudent(overrides: Partial<Student> = {}): Student {
  return {
    id: STUDENT_ID,
    firstName: 'Sok',
    lastName: 'Dara',
    email: 'sok.dara@example.com',
    phone: '012345678',
    userId: STUDENT_USER_ID,
    ...overrides,
  } as Student;
}

function buildInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: INVOICE_ID,
    invoiceNumber: 'INV-2026-000042',
    enrollmentId: ENROLLMENT_ID,
    billingPurpose: 'enrollment_fee',
    status: InvoiceStatus.ISSUED,
    billToName: 'Sok Dara',
    billToEmail: 'sok.dara@example.com',
    billToPhone: '012345678',
    invoiceDate: '2026-12-17',
    dueDate: null,
    currency: 'USD',
    subtotal: '200.00',
    discountAmount: '50.00',
    taxAmount: '0.00',
    totalAmount: '150.00',
    notes: null,
    createdBy: ACTOR_ID,
    issuedAt: new Date('2026-12-17T00:00:00.000Z'),
    voidedAt: null,
    voidedBy: null,
    voidReason: null,
    items: [],
    statusHistory: [],
    createdAt: new Date('2026-12-17T00:00:00.000Z'),
    updatedAt: new Date('2026-12-17T00:00:00.000Z'),
    deletedAt: null,
    ...overrides,
  } as Invoice;
}

function createFinancialQueryMock(): ReturnType<typeof vi.fn> {
  return vi.fn(async (sql: string) => {
    if (sql.includes("nextval('invoice_number_seq')")) {
      return [{ sequence: '42' }];
    }
    if (sql.includes('paid_amount')) {
      return [{ paid_amount: '150.00' }];
    }
    if (sql.includes('refunded_amount')) {
      return [{ refunded_amount: '0.00' }];
    }
    if (sql.includes('FROM payment_refunds')) {
      return [];
    }
    if (sql.includes('FROM payments')) {
      return [];
    }
    return [];
  });
}

describe('InvoicesService', () => {
  let service: InvoicesService;
  let manager: {
    getRepository: ReturnType<typeof vi.fn>;
    query: ReturnType<typeof vi.fn>;
  };
  let dataSource: {
    transaction: ReturnType<typeof vi.fn>;
    getRepository: ReturnType<typeof vi.fn>;
    manager: { query: ReturnType<typeof vi.fn> };
  };
  let invoiceRepository: Record<string, ReturnType<typeof vi.fn>>;
  let itemRepository: Record<string, ReturnType<typeof vi.fn>>;
  let historyRepository: Record<string, ReturnType<typeof vi.fn>>;
  let enrollmentRepository: Record<string, ReturnType<typeof vi.fn>>;
  let membershipRepository: Record<string, ReturnType<typeof vi.fn>>;
  let studentRepository: Record<string, ReturnType<typeof vi.fn>>;
  let auditLogsService: { record: ReturnType<typeof vi.fn> };
  let dataScopeService: { requireScope: ReturnType<typeof vi.fn> };
  let pdfService: {
    generateInvoicePdf: ReturnType<typeof vi.fn>;
    storeDocument: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    invoiceRepository = {
      findOne: vi.fn(),
      findOneOrFail: vi.fn(),
      create: vi.fn((input: Partial<Invoice>) => ({
        id: INVOICE_ID,
        ...input,
      })),
      save: vi.fn(async (invoice: Invoice) => invoice),
      createQueryBuilder: vi.fn(),
    };
    itemRepository = {
      create: vi.fn((input: Partial<InvoiceItem>) => input),
      save: vi.fn(async (item: InvoiceItem) => item),
    };
    historyRepository = {
      create: vi.fn((input: Partial<InvoiceStatusHistory>) => input),
      save: vi.fn(async (history: InvoiceStatusHistory) => history),
    };
    enrollmentRepository = { findOne: vi.fn() };
    membershipRepository = { findOne: vi.fn() };
    studentRepository = { findOne: vi.fn() };

    manager = {
      getRepository: vi.fn((entity: unknown) => {
        if (entity === Invoice) return invoiceRepository;
        if (entity === InvoiceItem) return itemRepository;
        if (entity === InvoiceStatusHistory) return historyRepository;
        if (entity === Enrollment) return enrollmentRepository;
        if (entity === StudentMembership) return membershipRepository;
        if (entity === Student) return studentRepository;
        throw new Error('Repository not mocked');
      }),
      query: createFinancialQueryMock(),
    };

    dataSource = {
      transaction: vi.fn(
        async (work: (entityManager: EntityManager) => Promise<unknown>) =>
          work(manager as unknown as EntityManager),
      ),
      getRepository: vi.fn((entity: unknown) => {
        if (entity === Invoice) return invoiceRepository;
        throw new Error('Repository not mocked');
      }),
      manager: { query: createFinancialQueryMock() },
    };

    auditLogsService = { record: vi.fn().mockResolvedValue(undefined) };
    dataScopeService = {
      requireScope: vi.fn().mockResolvedValue(DataScope.ALL),
    };
    pdfService = {
      generateInvoicePdf: vi.fn().mockResolvedValue(Buffer.from('%PDF-1.4')),
      storeDocument: vi.fn().mockResolvedValue('invoices/inv.pdf'),
    };

    service = new InvoicesService(
      dataSource as unknown as DataSource,
      auditLogsService as unknown as AuditLogsService,
      dataScopeService as unknown as DataScopeService,
      pdfService as unknown as PdfService,
    );
  });

  describe('create', () => {
    it('calculates totals from the enrollment, issues the invoice, and audits it', async () => {
      enrollmentRepository.findOne.mockResolvedValue(buildEnrollment());
      studentRepository.findOne.mockResolvedValue(buildStudent());
      invoiceRepository.findOne.mockResolvedValue(null);

      const loaded = buildInvoice({
        items: [
          {
            description: 'Course enrollment fee',
            quantity: '1',
            unitPrice: '200.00',
            discountAmount: '0.00',
            taxAmount: '0.00',
            lineTotal: '200.00',
          } as InvoiceItem,
        ],
      });
      invoiceRepository.findOneOrFail.mockResolvedValue(loaded);

      const result = await service.create(
        { enrollmentId: ENROLLMENT_ID },
        ACTOR_ID,
      );

      expect(enrollmentRepository.findOne).toHaveBeenCalledWith({
        where: { id: ENROLLMENT_ID },
        lock: { mode: 'pessimistic_write' },
      });
      expect(invoiceRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          invoiceNumber: 'INV-2026-000042',
          enrollmentId: ENROLLMENT_ID,
          billingPurpose: 'enrollment_fee',
          status: InvoiceStatus.ISSUED,
          subtotal: '200.00',
          discountAmount: '50.00',
          taxAmount: '0.00',
          totalAmount: '150.00',
          currency: 'USD',
        }),
      );
      expect(itemRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          unitPrice: '200.00',
          lineTotal: '200.00',
        }),
      );
      expect(historyRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          oldStatus: null,
          newStatus: InvoiceStatus.ISSUED,
        }),
      );
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'invoice.created' }),
        manager,
      );
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'invoice.issued' }),
        manager,
      );
      expect(result.status).toBe(InvoiceStatus.ISSUED);
      expect(result.outstandingAmount).toBe('150.00');
      expect(result.isOverdue).toBe(false);
    });

    it('rejects a duplicate invoice for the same enrollment and billing purpose', async () => {
      enrollmentRepository.findOne.mockResolvedValue(buildEnrollment());
      studentRepository.findOne.mockResolvedValue(buildStudent());
      invoiceRepository.findOne.mockResolvedValue(buildInvoice());

      await expect(
        service.create({ enrollmentId: ENROLLMENT_ID }, ACTOR_ID),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(invoiceRepository.save).not.toHaveBeenCalled();
    });

    it('rejects creation for a cancelled enrollment', async () => {
      enrollmentRepository.findOne.mockResolvedValue(
        buildEnrollment({ status: EnrollmentStatus.CANCELLED }),
      );

      await expect(
        service.create({ enrollmentId: ENROLLMENT_ID }, ACTOR_ID),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(invoiceRepository.save).not.toHaveBeenCalled();
    });

    it('rejects creation when the enrollment is not found', async () => {
      enrollmentRepository.findOne.mockResolvedValue(null);

      await expect(
        service.create({ enrollmentId: ENROLLMENT_ID }, ACTOR_ID),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('createMembershipInvoice', () => {
    it('issues a membership invoice with a null enrollment and the membership subject', async () => {
      const student = buildStudent();
      const membership = {
        id: '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e50199',
        membershipNumber: 'MEM-2026-000042',
        studentId: STUDENT_ID,
        planId: '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e50198',
        status: MembershipStatus.PENDING_PAYMENT,
        planName: 'Gold',
        durationType: MembershipDuration.MONTHLY,
        durationDays: null,
        price: '75.00',
        currency: 'USD',
      } as StudentMembership;

      const result = await service.createMembershipInvoice(
        manager as unknown as EntityManager,
        {
          student,
          membership,
          createdBy: ACTOR_ID,
          notes: 'First membership',
        },
      );

      expect(invoiceRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          invoiceNumber: 'INV-2026-000042',
          enrollmentId: null,
          studentId: STUDENT_ID,
          studentMembershipId: membership.id,
          billingPurpose: 'membership_fee',
          status: InvoiceStatus.ISSUED,
          totalAmount: '75.00',
          currency: 'USD',
        }),
      );
      expect(itemRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          description: 'Membership fee - Gold',
          lineTotal: '75.00',
        }),
      );
      expect(historyRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          oldStatus: null,
          newStatus: InvoiceStatus.ISSUED,
        }),
      );
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'invoice.created',
          description: expect.stringContaining('MEM-2026-000042'),
        }),
        manager,
      );
      expect(result.studentMembershipId).toBe(membership.id);
      expect(result.enrollmentId).toBeNull();
    });
  });

  describe('createSubscriptionInvoice', () => {
    it('issues a subscription invoice with null enrollment/membership, billing period and 3-day due date', async () => {
      const student = buildStudent();
      const subscription = {
        id: '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e50197',
        subscriptionNumber: 'SUB-2026-000042',
        studentId: STUDENT_ID,
        planId: '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e50196',
        status: SubscriptionStatus.PENDING_PAYMENT,
        planName: 'Gold Monthly',
        billingInterval: BillingInterval.MONTHLY,
        intervalCount: 1,
        price: '50.00',
        currency: 'USD',
      } as Subscription;
      const billingCycle = {
        id: '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e50195',
        subscriptionId: subscription.id,
        invoiceId: null,
        periodStart: new Date('2026-01-31T10:00:00.000Z'),
        periodEnd: new Date('2026-02-28T10:00:00.000Z'),
        amount: '50.00',
        currency: 'USD',
        status: BillingCycleStatus.PENDING,
      } as SubscriptionBillingCycle;

      const result = await service.createSubscriptionInvoice(
        manager as unknown as EntityManager,
        {
          student,
          subscription,
          billingCycle,
          createdBy: ACTOR_ID,
          notes: 'First cycle',
        },
      );

      const created = invoiceRepository.create.mock.calls[0][0] as Invoice;
      const days = Math.round(
        (Date.parse(`${created.dueDate}T00:00:00.000Z`) -
          Date.parse(`${created.invoiceDate}T00:00:00.000Z`)) /
          86400000,
      );

      expect(created).toEqual(
        expect.objectContaining({
          enrollmentId: null,
          studentId: STUDENT_ID,
          studentMembershipId: null,
          subscriptionId: subscription.id,
          billingPeriodStart: billingCycle.periodStart,
          billingPeriodEnd: billingCycle.periodEnd,
          billingPurpose: 'subscription_fee',
          status: InvoiceStatus.ISSUED,
          totalAmount: '50.00',
          currency: 'USD',
        }),
      );
      expect(days).toBe(3);
      expect(itemRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          description: 'Subscription fee - Gold Monthly',
          lineTotal: '50.00',
        }),
      );
      expect(historyRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({ newStatus: InvoiceStatus.ISSUED }),
      );
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'invoice.created',
          description: expect.stringContaining('SUB-2026-000042'),
        }),
        manager,
      );
      expect(result.subscriptionId).toBe(subscription.id);
      expect(result.enrollmentId).toBeNull();
    });
  });

  describe('findAll', () => {
    it('applies OWN scope, status, and date filters', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.OWN);

      const qb = {
        leftJoinAndSelect: vi.fn().mockReturnThis(),
        where: vi.fn().mockReturnThis(),
        andWhere: vi.fn().mockReturnThis(),
        orderBy: vi.fn().mockReturnThis(),
        skip: vi.fn().mockReturnThis(),
        take: vi.fn().mockReturnThis(),
        getManyAndCount: vi
          .fn()
          .mockResolvedValue([[buildInvoice()], 1]),
      };
      invoiceRepository.createQueryBuilder.mockReturnValue(qb);

      const result = await service.findAll(
        {
          page: 2,
          limit: 5,
          status: InvoiceStatus.ISSUED,
          dateFrom: '2026-01-01T00:00:00Z',
          dateTo: '2026-12-31T00:00:00Z',
        },
        STUDENT_USER_ID,
      );

      expect(qb.andWhere).toHaveBeenCalledWith(
        '(billingStudent.userId = :actorUserId OR enrollmentStudent.userId = :actorUserId)',
        { actorUserId: STUDENT_USER_ID },
      );
      expect(qb.andWhere).toHaveBeenCalledWith('invoice.status = :status', {
        status: InvoiceStatus.ISSUED,
      });
      expect(result.pagination).toEqual({
        page: 2,
        limit: 5,
        total: 1,
        totalPages: 1,
      });
    });

    it('denies ASSIGNED scope for financial records', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);

      await expect(
        service.findAll({ page: 1, limit: 20 }, ACTOR_ID),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('findOne', () => {
    it('enforces OWN scope by the student linked user account', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.OWN);
      invoiceRepository.findOne.mockResolvedValue(
        buildInvoice({
          enrollment: {
            student: { userId: STUDENT_USER_ID },
          } as Enrollment,
        }),
      );

      await expect(
        service.findOne(INVOICE_ID, STUDENT_USER_ID),
      ).resolves.toMatchObject({ id: INVOICE_ID });

      await expect(
        service.findOne(INVOICE_ID, ACTOR_ID),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });
  });

  describe('void', () => {
    it('voids an unpaid invoice and writes status history and audit', async () => {
      const invoice = buildInvoice();
      invoiceRepository.findOne
        .mockResolvedValueOnce({ id: INVOICE_ID, enrollmentId: ENROLLMENT_ID })
        .mockResolvedValueOnce(invoice);
      enrollmentRepository.findOne.mockResolvedValue(buildEnrollment());
      studentRepository.findOne.mockResolvedValue(buildStudent());
      manager.query.mockResolvedValueOnce([{ count: 0 }]);

      const result = await service.void(
        INVOICE_ID,
        { reason: 'Issued to wrong billing purpose' },
        ACTOR_ID,
      );

      expect(result.status).toBe(InvoiceStatus.VOID);
      expect(historyRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          oldStatus: InvoiceStatus.ISSUED,
          newStatus: InvoiceStatus.VOID,
        }),
      );
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'invoice.voided' }),
        manager,
      );
    });

    it('refuses to void an invoice with active or successful payments', async () => {
      invoiceRepository.findOne
        .mockResolvedValueOnce({ id: INVOICE_ID, enrollmentId: ENROLLMENT_ID })
        .mockResolvedValueOnce(buildInvoice());
      enrollmentRepository.findOne.mockResolvedValue(buildEnrollment());
      studentRepository.findOne.mockResolvedValue(buildStudent());
      manager.query.mockResolvedValueOnce([{ count: 1 }]);

      await expect(
        service.void(
          INVOICE_ID,
          { reason: 'Duplicate invoice, voiding now' },
          ACTOR_ID,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(invoiceRepository.save).not.toHaveBeenCalled();
    });
  });

  describe('recalculateStatus', () => {
    it('moves a partially paid invoice to PARTIALLY_PAID and records history', async () => {
      const invoice = buildInvoice({ totalAmount: '100.00' });
      invoiceRepository.findOne.mockResolvedValue(invoice);
      manager.query
        .mockResolvedValueOnce([{ paid_amount: '40.00' }])
        .mockResolvedValueOnce([{ refunded_amount: '0.00' }]);

      await service.recalculateStatus(
        manager as unknown as EntityManager,
        INVOICE_ID,
        ACTOR_ID,
      );

      expect(invoice.status).toBe(InvoiceStatus.PARTIALLY_PAID);
      expect(historyRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          oldStatus: InvoiceStatus.ISSUED,
          newStatus: InvoiceStatus.PARTIALLY_PAID,
        }),
      );
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'invoice.status_changed' }),
        manager,
      );
    });

    it('does not leave a fully refunded invoice marked PAID', async () => {
      const invoice = buildInvoice({
        status: InvoiceStatus.PAID,
        totalAmount: '100.00',
      });
      invoiceRepository.findOne.mockResolvedValue(invoice);
      manager.query
        .mockResolvedValueOnce([{ paid_amount: '100.00' }])
        .mockResolvedValueOnce([{ refunded_amount: '100.00' }]);

      await service.recalculateStatus(
        manager as unknown as EntityManager,
        INVOICE_ID,
        ACTOR_ID,
      );

      expect(invoice.status).toBe(InvoiceStatus.ISSUED);
      expect(invoice.status).not.toBe(InvoiceStatus.PAID);
    });

    it('skips void invoices', async () => {
      const invoice = buildInvoice({ status: InvoiceStatus.VOID });
      invoiceRepository.findOne.mockResolvedValue(invoice);
      manager.query.mockClear();

      await service.recalculateStatus(
        manager as unknown as EntityManager,
        INVOICE_ID,
        ACTOR_ID,
      );

      expect(invoice.status).toBe(InvoiceStatus.VOID);
      expect(manager.query).not.toHaveBeenCalled();
      expect(historyRepository.save).not.toHaveBeenCalled();
    });
  });
});
