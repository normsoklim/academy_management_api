import { ForbiddenException, NotFoundException } from '@nestjs/common';
import type { DataSource } from 'typeorm';

import { ReceiptsService } from './receipts.service.js';
import { PaymentReceipt } from './entities/payment-receipt.entity.js';
import { DataScopeService } from '../permissions/data-scope.service.js';
import { DataScope } from '../permissions/enums/data-scope.enum.js';
import { PdfService } from '../../common/documents/pdf.service.js';

const RECEIPT_ID = '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e50201';
const PAYMENT_ID = '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e50202';
const ACTOR_ID = '00000000-0000-4000-8000-000000000099';
const STUDENT_USER_ID = '00000000-0000-4000-8000-0000000000aa';

function buildReceipt(
  overrides: Partial<PaymentReceipt> = {},
): PaymentReceipt {
  return {
    id: RECEIPT_ID,
    receiptNumber: 'RCT-2026-000005',
    paymentId: PAYMENT_ID,
    payerName: 'Sok Dara',
    amount: '50.00',
    currency: 'USD',
    paymentMethod: 'cash',
    transactionReference: 'TXN-001',
    issuedAt: new Date('2026-12-17T00:00:00.000Z'),
    pdfUrl: null,
    voidedAt: null,
    voidReason: null,
    createdAt: new Date('2026-12-17T00:00:00.000Z'),
    payment: {
      id: PAYMENT_ID,
      paymentNumber: 'PAY-2026-000001',
      status: 'succeeded',
      enrollment: {
        enrollmentNumber: 'ENR-2026-000001',
        student: { userId: STUDENT_USER_ID },
      },
      invoice: { invoiceNumber: 'INV-2026-000042' },
    },
    ...overrides,
  } as PaymentReceipt;
}

describe('ReceiptsService', () => {
  let service: ReceiptsService;
  let repository: {
    findOne: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };
  let dataSource: { getRepository: ReturnType<typeof vi.fn> };
  let dataScopeService: { requireScope: ReturnType<typeof vi.fn> };
  let pdfService: {
    generateReceiptPdf: ReturnType<typeof vi.fn>;
    storeDocument: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    repository = {
      findOne: vi.fn(),
      save: vi.fn(async (receipt: PaymentReceipt) => receipt),
    };
    dataSource = {
      getRepository: vi.fn((entity: unknown) => {
        if (entity === PaymentReceipt) return repository;
        throw new Error('Repository not mocked');
      }),
    };
    dataScopeService = {
      requireScope: vi.fn().mockResolvedValue(DataScope.ALL),
    };
    pdfService = {
      generateReceiptPdf: vi.fn().mockResolvedValue(Buffer.from('%PDF-1.4')),
      storeDocument: vi.fn().mockResolvedValue('receipts/r.pdf'),
    };

    service = new ReceiptsService(
      dataSource as unknown as DataSource,
      dataScopeService as unknown as DataScopeService,
      pdfService as unknown as PdfService,
    );
  });

  describe('findOne', () => {
    it('lets ALL scope read any receipt', async () => {
      repository.findOne.mockResolvedValue(buildReceipt());

      await expect(service.findOne(RECEIPT_ID, ACTOR_ID)).resolves.toMatchObject(
        { id: RECEIPT_ID },
      );
    });

    it('allows own student to read only their own receipt under OWN scope', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.OWN);
      repository.findOne.mockResolvedValue(buildReceipt());

      await expect(
        service.findOne(RECEIPT_ID, STUDENT_USER_ID),
      ).resolves.toMatchObject({ id: RECEIPT_ID });

      await expect(
        service.findOne(RECEIPT_ID, ACTOR_ID),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('denies trainers with ASSIGNED scope', async () => {
      dataScopeService.requireScope.mockResolvedValue(DataScope.ASSIGNED);
      repository.findOne.mockResolvedValue(buildReceipt());

      await expect(
        service.findOne(RECEIPT_ID, ACTOR_ID),
      ).rejects.toBeInstanceOf(ForbiddenException);
    });

    it('throws not found for unknown receipts', async () => {
      repository.findOne.mockResolvedValue(null);

      await expect(
        service.findOne(RECEIPT_ID, ACTOR_ID),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('getPdf', () => {
    it('stores the PDF under a private storage key and records that key', async () => {
      repository.findOne.mockResolvedValue(buildReceipt());

      const result = await service.getPdf(RECEIPT_ID, ACTOR_ID);

      expect(pdfService.generateReceiptPdf).toHaveBeenCalledWith(
        expect.objectContaining({
          receiptNumber: 'RCT-2026-000005',
          amount: '50.00',
          currency: 'USD',
          enrollmentNumber: 'ENR-2026-000001',
        }),
      );
      expect(pdfService.storeDocument).toHaveBeenCalledWith(
        `receipts/${RECEIPT_ID}.pdf`,
        expect.any(Buffer),
      );
      expect(repository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          pdfUrl: `receipts/${RECEIPT_ID}.pdf`,
        }),
      );
      expect(result.filename).toBe('RCT-2026-000005.pdf');
      expect(result.buffer).toEqual(Buffer.from('%PDF-1.4'));
    });
  });
});
