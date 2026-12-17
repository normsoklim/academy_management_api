import type { ConfigService } from '@nestjs/config';
import type { DataSource, EntityManager } from 'typeorm';

import { RefundsService } from './refunds.service.js';
import { Payment } from './entities/payment.entity.js';
import { PaymentRefund } from './entities/payment-refund.entity.js';
import { PaymentRefundStatusHistory } from './entities/payment-refund-status-history.entity.js';
import { RefundStatus } from './enums/refund-status.enum.js';
import { Enrollment } from '../enrollments/entities/enrollment.entity.js';
import { Invoice } from '../invoices/entities/invoice.entity.js';
import { InvoicesService } from '../invoices/invoices.service.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { DataScopeService } from '../permissions/data-scope.service.js';
import { DataScope } from '../permissions/enums/data-scope.enum.js';

const ENROLLMENT_ID = '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e50401';
const INVOICE_ID = '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e50402';
const PAYMENT_ID = '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e50403';
const REFUND_ID = '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e50404';
const ACTOR_ID = '00000000-0000-4000-8000-000000000099';

describe('RefundsService invoice integration', () => {
  let service: RefundsService;
  let manager: {
    getRepository: ReturnType<typeof vi.fn>;
    query: ReturnType<typeof vi.fn>;
  };
  let dataSource: { transaction: ReturnType<typeof vi.fn> };
  let injectedPaymentRepository: { findOne: ReturnType<typeof vi.fn> };
  let txRefundRepository: {
    findOne: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };
  let txHistoryRepository: {
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };
  let txEnrollmentRepository: { findOne: ReturnType<typeof vi.fn> };
  let txInvoiceRepository: { findOne: ReturnType<typeof vi.fn> };
  let txPaymentRepository: { findOne: ReturnType<typeof vi.fn> };
  let auditLogsService: { record: ReturnType<typeof vi.fn> };
  let dataScopeService: { requireScope: ReturnType<typeof vi.fn> };
  let invoicesService: { recalculateStatus: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    injectedPaymentRepository = { findOne: vi.fn() };
    txRefundRepository = {
      findOne: vi.fn(),
      create: vi.fn((input: Partial<PaymentRefund>) => input),
      save: vi.fn(async (refund: PaymentRefund) => refund),
    };
    txHistoryRepository = {
      create: vi.fn((input: Partial<PaymentRefundStatusHistory>) => input),
      save: vi.fn(async (history: PaymentRefundStatusHistory) => history),
    };
    txEnrollmentRepository = { findOne: vi.fn() };
    txInvoiceRepository = { findOne: vi.fn() };
    txPaymentRepository = { findOne: vi.fn() };

    manager = {
      getRepository: vi.fn((entity: unknown) => {
        if (entity === PaymentRefund) return txRefundRepository;
        if (entity === PaymentRefundStatusHistory) return txHistoryRepository;
        if (entity === Enrollment) return txEnrollmentRepository;
        if (entity === Invoice) return txInvoiceRepository;
        if (entity === Payment) return txPaymentRepository;
        throw new Error('Repository not mocked');
      }),
      query: vi.fn().mockResolvedValue([]),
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

    service = new RefundsService(
      { findOne: vi.fn() } as never,
      { findOne: vi.fn() } as never,
      injectedPaymentRepository as never,
      { findOne: vi.fn() } as never,
      dataSource as unknown as DataSource,
      auditLogsService as unknown as AuditLogsService,
      dataScopeService as unknown as DataScopeService,
      { get: vi.fn() } as unknown as ConfigService,
      invoicesService as unknown as InvoicesService,
    );
  });

  it('recalculates the invoice status inside the transaction when a refund succeeds', async () => {
    const payment = {
      id: PAYMENT_ID,
      paymentNumber: 'PAY-2026-000001',
      enrollmentId: ENROLLMENT_ID,
      invoiceId: INVOICE_ID,
    } as Payment;
    const refund = {
      id: REFUND_ID,
      refundNumber: 'REF-2026-000001',
      paymentId: PAYMENT_ID,
      amount: '25.00',
      reason: 'Partial refund',
      status: RefundStatus.PROCESSING,
      transactionReference: null,
      processedAt: null,
    } as PaymentRefund;

    txRefundRepository.findOne
      .mockResolvedValueOnce({ id: REFUND_ID, paymentId: PAYMENT_ID })
      .mockResolvedValueOnce(refund);
    injectedPaymentRepository.findOne.mockResolvedValue(payment);
    txEnrollmentRepository.findOne.mockResolvedValue({
      id: ENROLLMENT_ID,
      enrollmentNumber: 'ENR-2026-000001',
    });
    txInvoiceRepository.findOne.mockResolvedValue({
      id: INVOICE_ID,
    });
    txPaymentRepository.findOne.mockResolvedValue(payment);
    txRefundRepository.save.mockImplementation(async (entity) => entity);

    const result = await service.complete(
      REFUND_ID,
      ACTOR_ID,
      { transactionReference: 'BANK-REF-1', reason: 'Refund sent' },
    );

    expect(result.status).toBe(RefundStatus.SUCCEEDED);
    expect(txInvoiceRepository.findOne).toHaveBeenCalledWith({
      where: { id: INVOICE_ID },
      lock: { mode: 'pessimistic_write' },
    });
    expect(invoicesService.recalculateStatus).toHaveBeenCalledWith(
      manager,
      INVOICE_ID,
      ACTOR_ID,
      {},
    );
    expect(auditLogsService.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'refund.succeeded' }),
      manager,
    );
  });

  it('completes a legacy payment refund without an invoice', async () => {
    const payment = {
      id: PAYMENT_ID,
      paymentNumber: 'PAY-2026-000001',
      enrollmentId: ENROLLMENT_ID,
      invoiceId: null,
    } as Payment;
    const refund = {
      id: REFUND_ID,
      refundNumber: 'REF-2026-000002',
      paymentId: PAYMENT_ID,
      amount: '25.00',
      reason: 'Partial refund',
      status: RefundStatus.PROCESSING,
    } as PaymentRefund;

    txRefundRepository.findOne
      .mockResolvedValueOnce({ id: REFUND_ID, paymentId: PAYMENT_ID })
      .mockResolvedValueOnce(refund);
    injectedPaymentRepository.findOne.mockResolvedValue(payment);
    txEnrollmentRepository.findOne.mockResolvedValue({
      id: ENROLLMENT_ID,
      enrollmentNumber: 'ENR-2026-000001',
    });
    txPaymentRepository.findOne.mockResolvedValue(payment);

    const result = await service.complete(REFUND_ID, ACTOR_ID, {});

    expect(result.status).toBe(RefundStatus.SUCCEEDED);
    expect(invoicesService.recalculateStatus).not.toHaveBeenCalled();
  });
});
