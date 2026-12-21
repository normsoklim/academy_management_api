import { BadRequestException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { DataSource, EntityManager } from 'typeorm';

import { PaymentsService } from './payments.service.js';
import { Payment } from './entities/payment.entity.js';
import { PaymentStatusHistory } from './entities/payment-status-history.entity.js';
import { PaymentStatus } from './enums/payment-status.enum.js';
import { PaymentMethod } from './enums/payment-method.enum.js';
import { PaymentProvider } from './enums/payment-provider.enum.js';
import { Enrollment } from '../enrollments/entities/enrollment.entity.js';
import { EnrollmentStatus } from '../enrollments/enums/enrollment-status.enum.js';
import { Student } from '../students/entities/student.entity.js';
import { Invoice } from '../invoices/entities/invoice.entity.js';
import { InvoiceStatus } from '../invoices/enums/invoice-status.enum.js';
import { InvoicesService } from '../invoices/invoices.service.js';
import { MembershipsService } from '../memberships/memberships.service.js';
import { SubscriptionsService } from '../subscriptions/subscriptions.service.js';
import { StudentMembership } from '../memberships/entities/student-membership.entity.js';
import { MembershipStatus } from '../memberships/enums/membership-status.enum.js';
import { Subscription } from '../subscriptions/entities/subscription.entity.js';
import { SubscriptionBillingCycle } from '../subscriptions/entities/subscription-billing-cycle.entity.js';
import { SubscriptionStatus } from '../subscriptions/enums/subscription-status.enum.js';
import { BillingCycleStatus } from '../subscriptions/enums/billing-cycle-status.enum.js';
import { PaymentReceipt } from '../receipts/entities/payment-receipt.entity.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { DataScopeService } from '../permissions/data-scope.service.js';
import { DataScope } from '../permissions/enums/data-scope.enum.js';

const ENROLLMENT_ID = '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e50301';
const INVOICE_ID = '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e50302';
const PAYMENT_ID = '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e50303';
const STUDENT_ID = '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e50304';
const RECEIPT_ID = '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e50305';
const MEMBERSHIP_ID = '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e50306';
const SUBSCRIPTION_ID = '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e50308';
const BILLING_CYCLE_ID = '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e50309';
const ACTOR_ID = '00000000-0000-4000-8000-000000000099';

function buildEnrollment(): Enrollment {
  return {
    id: ENROLLMENT_ID,
    enrollmentNumber: 'ENR-2026-000001',
    studentId: STUDENT_ID,
    status: EnrollmentStatus.CONFIRMED,
    finalPrice: '100.00',
    basePrice: '100.00',
    discountAmount: '0.00',
    currency: 'USD',
  } as Enrollment;
}

function buildInvoice(overrides: Partial<Invoice> = {}): Invoice {
  return {
    id: INVOICE_ID,
    invoiceNumber: 'INV-2026-000042',
    enrollmentId: ENROLLMENT_ID,
    billingPurpose: 'enrollment_fee',
    status: InvoiceStatus.ISSUED,
    currency: 'USD',
    totalAmount: '100.00',
    ...overrides,
  } as Invoice;
}

function buildMembership(
  overrides: Partial<StudentMembership> = {},
): StudentMembership {
  return {
    id: MEMBERSHIP_ID,
    membershipNumber: 'MEM-2026-000001',
    studentId: STUDENT_ID,
    planId: '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e50307',
    status: MembershipStatus.PENDING_PAYMENT,
    planName: 'Gold',
    durationType: 'monthly',
    durationDays: null,
    price: '100.00',
    currency: 'USD',
    ...overrides,
  } as StudentMembership;
}

function buildMembershipInvoice(
  overrides: Partial<Invoice> = {},
): Invoice {
  return buildInvoice({
    enrollmentId: null,
    studentId: STUDENT_ID,
    studentMembershipId: MEMBERSHIP_ID,
    billingPurpose: 'membership_fee',
    ...overrides,
  });
}

function buildSubscription(
  overrides: Partial<Subscription> = {},
): Subscription {
  return {
    id: SUBSCRIPTION_ID,
    subscriptionNumber: 'SUB-2026-000001',
    studentId: STUDENT_ID,
    planId: '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e50310',
    status: SubscriptionStatus.ACTIVE,
    planName: 'Gold Monthly',
    billingInterval: 'monthly',
    intervalCount: 1,
    price: '100.00',
    currency: 'USD',
    ...overrides,
  } as Subscription;
}

function buildSubscriptionInvoice(
  overrides: Partial<Invoice> = {},
): Invoice {
  return buildInvoice({
    enrollmentId: null,
    studentId: STUDENT_ID,
    studentMembershipId: null,
    subscriptionId: SUBSCRIPTION_ID,
    billingPurpose: 'subscription_fee',
    ...overrides,
  });
}

function buildPayment(overrides: Partial<Payment> = {}): Payment {
  return {
    id: PAYMENT_ID,
    paymentNumber: 'PAY-2026-000001',
    enrollmentId: ENROLLMENT_ID,
    invoiceId: INVOICE_ID,
    amount: '100.00',
    currency: 'USD',
    method: PaymentMethod.CASH,
    provider: PaymentProvider.MANUAL,
    status: PaymentStatus.PENDING,
    receiptNumber: null,
    transactionReference: null,
    createdBy: '00000000-0000-4000-8000-0000000000bb',
    verifiedBy: null,
    verifiedAt: null,
    receivedAt: null,
    ...overrides,
  } as Payment;
}

function createManagerQuery(options?: {
  committed?: string;
  paid?: string;
  refunded?: string;
  receiptSequence?: string;
}): ReturnType<typeof vi.fn> {
  const committed = options?.committed ?? '0.00';
  const paid = options?.paid ?? '0.00';
  const refunded = options?.refunded ?? '0.00';

  return vi.fn(async (sql: string) => {
    if (sql.includes("nextval('payment_number_seq')")) {
      return [{ sequence: '7' }];
    }
    if (sql.includes("nextval('receipt_number_seq')")) {
      return [{ sequence: options?.receiptSequence ?? '5' }];
    }
    if (sql.includes('paid_amount')) {
      return [{ paid_amount: paid }];
    }
    if (sql.includes('refunded_amount')) {
      return [{ refunded_amount: refunded }];
    }
    if (sql.includes('FROM payment_refunds')) {
      return [
        { successful_refunds: refunded, refunded_amount: refunded },
      ];
    }
    if (sql.includes('FROM payments')) {
      return [
        {
          successful_payments: paid,
          reserved_payments: committed,
          committed_payments: committed,
          paid_amount: paid,
        },
      ];
    }
    return [];
  });
}

describe('PaymentsService invoice integration', () => {
  let service: PaymentsService;
  let dataSource: {
    transaction: ReturnType<typeof vi.fn>;
  };
  let manager: {
    getRepository: ReturnType<typeof vi.fn>;
    query: ReturnType<typeof vi.fn>;
  };
  let paymentRepository: { findOne: ReturnType<typeof vi.fn> };
  let enrollmentRepository: { findOne: ReturnType<typeof vi.fn> };
  let historyRepository: {
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };
  let txPaymentRepository: {
    findOne: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };
  let txEnrollmentRepository: { findOne: ReturnType<typeof vi.fn> };
  let txInvoiceRepository: { findOne: ReturnType<typeof vi.fn> };
  let txMembershipRepository: { findOne: ReturnType<typeof vi.fn> };
  let txSubscriptionRepository: { findOne: ReturnType<typeof vi.fn> };
  let txBillingCycleRepository: { findOne: ReturnType<typeof vi.fn> };
  let txStudentRepository: { findOne: ReturnType<typeof vi.fn> };
  let txHistoryRepository: {
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };
  let txReceiptRepository: {
    findOne: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };
  let auditLogsService: { record: ReturnType<typeof vi.fn> };
  let dataScopeService: { requireScope: ReturnType<typeof vi.fn> };
  let invoicesService: { recalculateStatus: ReturnType<typeof vi.fn> };
  let membershipsService: { activateAfterPayment: ReturnType<typeof vi.fn> };
  let subscriptionsService: {
    settleBillingCycleAfterPayment: ReturnType<typeof vi.fn>;
  };
  let promotionUsageService: { apply: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    paymentRepository = { findOne: vi.fn() };
    enrollmentRepository = { findOne: vi.fn() };
    historyRepository = {
      create: vi.fn((input: Partial<PaymentStatusHistory>) => input),
      save: vi.fn(async (history: PaymentStatusHistory) => history),
    };

    txPaymentRepository = {
      findOne: vi.fn(),
      create: vi.fn((input: Partial<Payment>) => ({
        id: PAYMENT_ID,
        ...input,
      })),
      save: vi.fn(async (payment: Payment) => payment),
    };
    txEnrollmentRepository = { findOne: vi.fn() };
    txInvoiceRepository = { findOne: vi.fn() };
    txMembershipRepository = { findOne: vi.fn() };
    txSubscriptionRepository = { findOne: vi.fn() };
    txBillingCycleRepository = { findOne: vi.fn() };
    txStudentRepository = { findOne: vi.fn() };
    txHistoryRepository = {
      create: vi.fn((input: Partial<PaymentStatusHistory>) => input),
      save: vi.fn(async (history: PaymentStatusHistory) => history),
    };
    txReceiptRepository = {
      findOne: vi.fn(),
      create: vi.fn((input: Partial<PaymentReceipt>) => ({
        id: RECEIPT_ID,
        ...input,
      })),
      save: vi.fn(async (receipt: PaymentReceipt) => receipt),
    };

    manager = {
      getRepository: vi.fn((entity: unknown) => {
        if (entity === Payment) return txPaymentRepository;
        if (entity === Enrollment) return txEnrollmentRepository;
        if (entity === Invoice) return txInvoiceRepository;
        if (entity === StudentMembership) return txMembershipRepository;
        if (entity === Subscription) return txSubscriptionRepository;
        if (entity === SubscriptionBillingCycle) {
          return txBillingCycleRepository;
        }
        if (entity === Student) return txStudentRepository;
        if (entity === PaymentStatusHistory) return txHistoryRepository;
        if (entity === PaymentReceipt) return txReceiptRepository;
        throw new Error('Repository not mocked');
      }),
      query: createManagerQuery(),
    };

    dataSource = {
      transaction: vi.fn(
        async (work: (entityManager: EntityManager) => Promise<unknown>) =>
          work(manager as unknown as EntityManager),
      ),
    };

    auditLogsService = { record: vi.fn().mockResolvedValue(undefined) };
    dataScopeService = {
      requireScope: vi.fn().mockResolvedValue(DataScope.ALL),
    };
    invoicesService = {
      recalculateStatus: vi.fn().mockResolvedValue(undefined),
    };
    membershipsService = {
      activateAfterPayment: vi.fn().mockResolvedValue(undefined),
    };
    subscriptionsService = {
      settleBillingCycleAfterPayment: vi
        .fn()
        .mockResolvedValue(undefined),
    };
    promotionUsageService = {
      apply: vi.fn().mockResolvedValue({
        status: 'APPLIED',
        requiresReconciliation: false,
      }),
    };

    service = new PaymentsService(
      paymentRepository as never,
      enrollmentRepository as never,
      historyRepository as never,
      dataSource as unknown as DataSource,
      auditLogsService as unknown as AuditLogsService,
      dataScopeService as unknown as DataScopeService,
      {
        get: vi.fn().mockReturnValue(false),
      } as unknown as ConfigService,
      invoicesService as unknown as InvoicesService,
      membershipsService as unknown as MembershipsService,
      subscriptionsService as unknown as SubscriptionsService,
      promotionUsageService as never,
    );
  });

  describe('create', () => {
    it('records a payment against the invoice and locks enrollment then invoice', async () => {
      txEnrollmentRepository.findOne.mockResolvedValue(buildEnrollment());
      txInvoiceRepository.findOne.mockResolvedValue(buildInvoice());
      txPaymentRepository.findOne.mockResolvedValue(null);
      txPaymentRepository.save.mockImplementation(async (payment: Payment) => payment);

      const result = await service.create(
        {
          enrollmentId: ENROLLMENT_ID,
          invoiceId: INVOICE_ID,
          amount: '30.00',
          method: PaymentMethod.CASH,
        },
        ACTOR_ID,
      );

      expect(txEnrollmentRepository.findOne).toHaveBeenCalledWith({
        where: { id: ENROLLMENT_ID },
        lock: { mode: 'pessimistic_write' },
      });
      expect(txInvoiceRepository.findOne).toHaveBeenCalledWith({
        where: { id: INVOICE_ID },
        lock: { mode: 'pessimistic_write' },
      });
      expect(txPaymentRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          invoiceId: INVOICE_ID,
          enrollmentId: ENROLLMENT_ID,
          amount: '30.00',
        }),
      );
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'payment.created',
          newValues: expect.objectContaining({ invoiceId: INVOICE_ID }),
        }),
        manager,
      );
      expect(result.invoiceId).toBe(INVOICE_ID);
    });

    it('rejects a payment that exceeds the available invoice balance including reserved payments', async () => {
      txEnrollmentRepository.findOne.mockResolvedValue(buildEnrollment());
      txInvoiceRepository.findOne.mockResolvedValue(buildInvoice());
      txPaymentRepository.findOne.mockResolvedValue(null);
      manager.query = createManagerQuery({ committed: '90.00' });

      await expect(
        service.create(
          {
            enrollmentId: ENROLLMENT_ID,
            invoiceId: INVOICE_ID,
            amount: '20.00',
            method: PaymentMethod.CASH,
          },
          ACTOR_ID,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(txPaymentRepository.save).not.toHaveBeenCalled();
    });

    it('rejects payments against a void invoice', async () => {
      txEnrollmentRepository.findOne.mockResolvedValue(buildEnrollment());
      txInvoiceRepository.findOne.mockResolvedValue(
        buildInvoice({ status: InvoiceStatus.VOID }),
      );
      txPaymentRepository.findOne.mockResolvedValue(null);

      await expect(
        service.create(
          {
            enrollmentId: ENROLLMENT_ID,
            invoiceId: INVOICE_ID,
            amount: '10.00',
            method: PaymentMethod.CASH,
          },
          ACTOR_ID,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(txPaymentRepository.save).not.toHaveBeenCalled();
    });

    it('rejects an invoice that belongs to another enrollment', async () => {
      txEnrollmentRepository.findOne.mockResolvedValue(buildEnrollment());
      txInvoiceRepository.findOne.mockResolvedValue(
        buildInvoice({ enrollmentId: 'another-enrollment' }),
      );
      txPaymentRepository.findOne.mockResolvedValue(null);

      await expect(
        service.create(
          {
            enrollmentId: ENROLLMENT_ID,
            invoiceId: INVOICE_ID,
            amount: '10.00',
            method: PaymentMethod.CASH,
          },
          ACTOR_ID,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('records a payment against a membership invoice without an enrollment', async () => {
      const membership = buildMembership();
      const invoice = buildMembershipInvoice();
      txPaymentRepository.findOne.mockResolvedValue(null);
      txInvoiceRepository.findOne
        .mockResolvedValueOnce(invoice)
        .mockResolvedValueOnce(invoice);
      txMembershipRepository.findOne.mockResolvedValue(membership);

      const result = await service.create(
        {
          invoiceId: INVOICE_ID,
          amount: '30.00',
          method: PaymentMethod.CASH,
        },
        ACTOR_ID,
      );

      expect(txMembershipRepository.findOne).toHaveBeenCalledWith({
        where: { id: MEMBERSHIP_ID },
        lock: { mode: 'pessimistic_write' },
      });
      expect(txPaymentRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          enrollmentId: null,
          studentId: STUDENT_ID,
          invoiceId: INVOICE_ID,
          amount: '30.00',
          currency: 'USD',
        }),
      );
      expect(result.enrollmentId).toBeNull();
      expect(result.studentId).toBe(STUDENT_ID);
    });

    it('records a payment against an active subscription renewal invoice', async () => {
      const subscription = buildSubscription();
      const invoice = buildSubscriptionInvoice();
      txPaymentRepository.findOne.mockResolvedValue(null);
      txInvoiceRepository.findOne.mockResolvedValue(invoice);
      txSubscriptionRepository.findOne.mockResolvedValue(subscription);
      txBillingCycleRepository.findOne.mockResolvedValue({
        id: BILLING_CYCLE_ID,
        subscriptionId: SUBSCRIPTION_ID,
        invoiceId: INVOICE_ID,
        status: BillingCycleStatus.INVOICED,
      });

      const result = await service.create(
        {
          invoiceId: INVOICE_ID,
          amount: '100.00',
          method: PaymentMethod.CASH,
        },
        ACTOR_ID,
      );

      expect(txSubscriptionRepository.findOne).toHaveBeenCalledWith({
        where: { id: SUBSCRIPTION_ID },
        lock: { mode: 'pessimistic_write' },
      });
      expect(txBillingCycleRepository.findOne).toHaveBeenCalledWith({
        where: { invoiceId: INVOICE_ID },
        lock: { mode: 'pessimistic_write' },
      });
      expect(txPaymentRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          enrollmentId: null,
          studentId: STUDENT_ID,
          invoiceId: INVOICE_ID,
          amount: '100.00',
          currency: 'USD',
        }),
      );
      expect(result.invoiceId).toBe(INVOICE_ID);
    });
  });

  describe('verify', () => {
    it('activates a pending membership in the same transaction as membership payment verification', async () => {
      const membership = buildMembership();
      const invoice = buildMembershipInvoice();
      const payment = buildPayment({
        enrollmentId: null,
        studentId: STUDENT_ID,
      });
      txPaymentRepository.findOne.mockResolvedValue(payment);
      txInvoiceRepository.findOne
        .mockResolvedValueOnce(invoice)
        .mockResolvedValueOnce(invoice);
      txMembershipRepository.findOne.mockResolvedValue(membership);
      txStudentRepository.findOne.mockResolvedValue({
        id: STUDENT_ID,
        firstName: 'Sok',
        lastName: 'Dara',
      });
      txReceiptRepository.findOne.mockResolvedValue(null);
      manager.query = createManagerQuery({
        committed: '100.00',
        receiptSequence: '9',
      });

      const result = await service.verify(
        PAYMENT_ID,
        ACTOR_ID,
        'Checked bank slip',
      );

      expect(result.status).toBe(PaymentStatus.SUCCEEDED);
      expect(result.receiptNumber).toBe('RCT-2026-000009');
      expect(invoicesService.recalculateStatus).toHaveBeenCalledWith(
        manager,
        INVOICE_ID,
        ACTOR_ID,
        {},
      );
      expect(membershipsService.activateAfterPayment).toHaveBeenCalledWith(
        manager,
        MEMBERSHIP_ID,
        ACTOR_ID,
        {},
      );
      expect(promotionUsageService.apply).not.toHaveBeenCalled();
    });

    it('settles the subscription billing cycle in the same transaction as subscription payment verification', async () => {
      const subscription = buildSubscription();
      const invoice = buildSubscriptionInvoice();
      const payment = buildPayment({
        enrollmentId: null,
        studentId: STUDENT_ID,
      });
      txPaymentRepository.findOne.mockResolvedValue(payment);
      txInvoiceRepository.findOne.mockResolvedValue(invoice);
      txSubscriptionRepository.findOne.mockResolvedValue(subscription);
      txBillingCycleRepository.findOne.mockResolvedValue({
        id: BILLING_CYCLE_ID,
        subscriptionId: SUBSCRIPTION_ID,
        invoiceId: INVOICE_ID,
        status: BillingCycleStatus.INVOICED,
      });
      txStudentRepository.findOne.mockResolvedValue({
        id: STUDENT_ID,
        firstName: 'Sok',
        lastName: 'Dara',
      });
      txReceiptRepository.findOne.mockResolvedValue(null);
      manager.query = createManagerQuery({
        committed: '100.00',
        receiptSequence: '9',
      });

      const result = await service.verify(
        PAYMENT_ID,
        ACTOR_ID,
        'Checked bank slip',
      );

      expect(result.status).toBe(PaymentStatus.SUCCEEDED);
      expect(
        subscriptionsService.settleBillingCycleAfterPayment,
      ).toHaveBeenCalledWith(
        manager,
        SUBSCRIPTION_ID,
        INVOICE_ID,
        ACTOR_ID,
        {},
      );
      expect(membershipsService.activateAfterPayment).not.toHaveBeenCalled();
    });

    it('creates one receipt, mirrors its number, and recalculates the invoice status', async () => {
      const payment = buildPayment();
      txPaymentRepository.findOne.mockResolvedValue(payment);
      txEnrollmentRepository.findOne.mockResolvedValue(buildEnrollment());
      txInvoiceRepository.findOne.mockResolvedValue(buildInvoice());
      txStudentRepository.findOne.mockResolvedValue({
        id: STUDENT_ID,
        firstName: 'Sok',
        lastName: 'Dara',
      });
      txReceiptRepository.findOne.mockResolvedValue(null);
      manager.query = createManagerQuery({
        committed: '100.00',
        receiptSequence: '5',
      });

      const result = await service.verify(
        PAYMENT_ID,
        ACTOR_ID,
        'Checked bank slip',
      );

      expect(txReceiptRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          receiptNumber: 'RCT-2026-000005',
          paymentId: PAYMENT_ID,
          payerName: 'Sok Dara',
          amount: '100.00',
          currency: 'USD',
          paymentMethod: PaymentMethod.CASH,
        }),
      );
      expect(result.status).toBe(PaymentStatus.SUCCEEDED);
      expect(result.receiptNumber).toBe('RCT-2026-000005');
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'receipt.generated' }),
        manager,
      );
      expect(invoicesService.recalculateStatus).toHaveBeenCalledWith(
        manager,
        INVOICE_ID,
        ACTOR_ID,
        {},
      );
      expect(promotionUsageService.apply).toHaveBeenCalledWith(
        manager,
        ENROLLMENT_ID,
      );
    });
  });

  describe('confirmProviderPayment', () => {
    it('reuses an existing receipt on idempotent retry without issuing another number', async () => {
      const payment = buildPayment({
        status: PaymentStatus.SUCCEEDED,
        receiptNumber: 'RCT-2026-000004',
      });
      txPaymentRepository.findOne.mockResolvedValue(payment);
      txEnrollmentRepository.findOne.mockResolvedValue(buildEnrollment());
      txInvoiceRepository.findOne.mockResolvedValue(buildInvoice());
      txReceiptRepository.findOne.mockResolvedValue({
        id: RECEIPT_ID,
        receiptNumber: 'RCT-2026-000004',
        paymentId: PAYMENT_ID,
      } as PaymentReceipt);

      const result = await service.confirmProviderPayment(
        PAYMENT_ID,
        'aba_payway',
        'event-1',
        'txn-1',
        '100.00',
        'USD',
      );

      expect(result.receiptNumber).toBe('RCT-2026-000004');
      expect(txReceiptRepository.create).not.toHaveBeenCalled();
      expect(txReceiptRepository.save).not.toHaveBeenCalled();
      expect(
        manager.query.mock.calls.some(([sql]) =>
          String(sql).includes("nextval('receipt_number_seq')"),
        ),
      ).toBe(false);
      expect(invoicesService.recalculateStatus).toHaveBeenCalledWith(
        manager,
        INVOICE_ID,
        null,
        {},
      );
      expect(promotionUsageService.apply).toHaveBeenCalledWith(
        manager,
        ENROLLMENT_ID,
      );
    });

    it('applies reserved promotion usage only after provider-confirmed success', async () => {
      const payment = buildPayment();
      txPaymentRepository.findOne.mockResolvedValue(payment);
      txEnrollmentRepository.findOne.mockResolvedValue(buildEnrollment());
      txInvoiceRepository.findOne.mockResolvedValue(buildInvoice());
      txStudentRepository.findOne.mockResolvedValue({
        id: STUDENT_ID,
        firstName: 'Sok',
        lastName: 'Dara',
      });
      txReceiptRepository.findOne.mockResolvedValue(null);
      manager.query = createManagerQuery({
        committed: '100.00',
        receiptSequence: '6',
      });

      const result = await service.confirmProviderPayment(
        PAYMENT_ID,
        'aba_payway',
        'event-2',
        'txn-2',
        '100.00',
        'USD',
      );

      expect(result.status).toBe(PaymentStatus.SUCCEEDED);
      expect(result.receiptNumber).toBe('RCT-2026-000006');
      expect(promotionUsageService.apply).toHaveBeenCalledWith(
        manager,
        ENROLLMENT_ID,
      );
    });
  });
});
