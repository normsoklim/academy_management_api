import { BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { PaywayVerificationService } from './payway-verification.service.js';
import { PaywayHashService } from './payway-hash.service.js';

describe('PaywayVerificationService', () => {
  let service: PaywayVerificationService;
  let configService: ConfigService;
  let hashService: PaywayHashService;

  beforeEach(() => {
    configService = {
      get: vi.fn(),
    } as unknown as ConfigService;

    hashService = new PaywayHashService();
    service = new PaywayVerificationService(configService, hashService);
  });

  describe('verifyTransaction', () => {
    it('throws error when configuration is incomplete', async () => {
      vi.mocked(configService.get).mockReturnValue(undefined);

      await expect(
        service.verifyTransaction('PAY-2026-000001'),
      ).rejects.toThrow(BadRequestException);
    });

    it('throws error when base URL is missing', async () => {
      vi.mocked(configService.get).mockImplementation((key) => {
        const config: Record<string, string> = {
          ABA_PAYWAY_CHECK_URL: '/api/payment-gateway/v1/payments/check-transaction-2',
          ABA_PAYWAY_MERCHANT_ID: 'ec482401',
          ABA_PAYWAY_API_KEY: 'test-api-key',
        };
        return config[key as string];
      });

      await expect(
        service.verifyTransaction('PAY-2026-000001'),
      ).rejects.toThrow(BadRequestException);
    });

    it('should call PayWay API with correct parameters', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          status: 'success',
          tran_id: 'PAY-2026-000001',
          amount: '150.00',
          currency: 'USD',
        }),
      });

      global.fetch = mockFetch;

      vi.mocked(configService.get).mockImplementation((key) => {
        const config: Record<string, string> = {
          ABA_PAYWAY_BASE_URL: 'https://checkout-sandbox.payway.com.kh',
          ABA_PAYWAY_CHECK_URL: '/api/payment-gateway/v1/payments/check-transaction-2',
          ABA_PAYWAY_MERCHANT_ID: 'ec482401',
          ABA_PAYWAY_API_KEY: 'test-api-key',
        };
        return config[key as string];
      });

      const result = await service.verifyTransaction('PAY-2026-000001');

      expect(mockFetch).toHaveBeenCalled();
      expect(result).toEqual({
        status: 'success',
        tran_id: 'PAY-2026-000001',
        amount: '150.00',
        currency: 'USD',
      });
    });

    it('normalizes the real check-transaction-2 response shape', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          data: {
            payment_status_code: 2,
            total_amount: 10.0,
            original_amount: 10.0,
            payment_amount: 0.0,
            payment_currency: '',
            apv: '',
            payment_status: 'PENDING',
            transaction_date: '2026-12-18 10:24:50',
          },
          status: {
            code: '00',
            message: 'Success!',
            tran_id: 'PAY-2026-000001',
          },
        }),
      });

      global.fetch = mockFetch;

      vi.mocked(configService.get).mockImplementation((key) => {
        const config: Record<string, string> = {
          ABA_PAYWAY_BASE_URL: 'https://checkout-sandbox.payway.com.kh',
          ABA_PAYWAY_CHECK_URL: '/api/payment-gateway/v1/payments/check-transaction-2',
          ABA_PAYWAY_MERCHANT_ID: 'ec482401',
          ABA_PAYWAY_API_KEY: 'test-api-key',
        };
        return config[key as string];
      });

      const result = await service.verifyTransaction('PAY-2026-000001');

      expect(result.payment_status).toBe('PENDING');
      expect(result.payment_status_code).toBe(2);
      expect(result.amount).toBe('10');
      expect(result.tran_id).toBe('PAY-2026-000001');
      // The API envelope code '00' must not be mistaken for a paid status.
      expect(service.isTransactionSuccessful(result)).toBe(false);
      expect(service.isTransactionPending(result)).toBe(true);
    });

    it('throws error when PayWay API returns non-OK status', async () => {
      const mockFetch = vi.fn().mockResolvedValue({
        ok: false,
        status: 400,
      });

      global.fetch = mockFetch;

      vi.mocked(configService.get).mockImplementation((key) => {
        const config: Record<string, string> = {
          ABA_PAYWAY_BASE_URL: 'https://checkout-sandbox.payway.com.kh',
          ABA_PAYWAY_CHECK_URL: '/api/payment-gateway/v1/payments/check-transaction-2',
          ABA_PAYWAY_MERCHANT_ID: 'ec482401',
          ABA_PAYWAY_API_KEY: 'test-api-key',
        };
        return config[key as string];
      });

      await expect(
        service.verifyTransaction('PAY-2026-000001'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('isTransactionSuccessful', () => {
    it('returns true for APPROVED payment_status', () => {
      const response = { payment_status: 'APPROVED' };
      expect(service.isTransactionSuccessful(response)).toBe(true);
    });

    it('returns false for PENDING payment_status', () => {
      const response = { payment_status: 'PENDING' };
      expect(service.isTransactionSuccessful(response)).toBe(false);
    });

    it('returns false for DECLINED payment_status', () => {
      const response = { payment_status: 'DECLINED' };
      expect(service.isTransactionSuccessful(response)).toBe(false);
    });

    it('does not treat the API envelope code 00 as a paid status', () => {
      const response = { status: { code: '00', message: 'Success!' } };
      expect(service.isTransactionSuccessful(response)).toBe(false);
    });

    it('returns true for success status', () => {
      const response = { status: 'success' };
      expect(service.isTransactionSuccessful(response)).toBe(true);
    });

    it('returns true for completed status', () => {
      const response = { status: 'completed' };
      expect(service.isTransactionSuccessful(response)).toBe(true);
    });

    it('returns true for paid status', () => {
      const response = { status: 'paid' };
      expect(service.isTransactionSuccessful(response)).toBe(true);
    });

    it('returns true for uppercase SUCCESS status', () => {
      const response = { status: 'SUCCESS' };
      expect(service.isTransactionSuccessful(response)).toBe(true);
    });

    it('returns false for failed status', () => {
      const response = { status: 'failed' };
      expect(service.isTransactionSuccessful(response)).toBe(false);
    });

    it('returns false for cancelled status', () => {
      const response = { status: 'cancelled' };
      expect(service.isTransactionSuccessful(response)).toBe(false);
    });

    it('returns false for undefined status', () => {
      const response = {};
      expect(service.isTransactionSuccessful(response)).toBe(false);
    });
  });

  describe('isTransactionPending', () => {
    it('returns true for PENDING payment_status', () => {
      expect(service.isTransactionPending({ payment_status: 'PENDING' })).toBe(
        true,
      );
    });

    it('returns true for payment_status_code 2', () => {
      expect(service.isTransactionPending({ payment_status_code: 2 })).toBe(
        true,
      );
    });

    it('returns true when PayWay reports tran_id not found (code 6)', () => {
      expect(
        service.isTransactionPending({
          status: { code: '6', message: 'tran_id not found' },
        }),
      ).toBe(true);
    });

    it('returns true when the status message says not found', () => {
      expect(
        service.isTransactionPending({
          status: { code: '99', message: 'Transaction not found' },
        }),
      ).toBe(true);
    });

    it('returns false for APPROVED payment_status', () => {
      expect(service.isTransactionPending({ payment_status: 'APPROVED' })).toBe(
        false,
      );
    });

    it('returns false for an empty response', () => {
      expect(service.isTransactionPending({})).toBe(false);
    });
  });

  describe('extractBankReference', () => {
    it('prefers apv over description', () => {
      const response = { apv: 'APV-123', description: 'BANK-REF-12345' };
      expect(service.extractBankReference(response)).toBe('APV-123');
    });

    it('returns description as bank reference', () => {
      const response = { description: 'BANK-REF-12345' };
      expect(service.extractBankReference(response)).toBe('BANK-REF-12345');
    });

    it('returns null when description is missing', () => {
      const response = {};
      expect(service.extractBankReference(response)).toBeNull();
    });

    it('returns null when description is null', () => {
      const response = { description: null };
      expect(service.extractBankReference(response)).toBeNull();
    });
  });
});
