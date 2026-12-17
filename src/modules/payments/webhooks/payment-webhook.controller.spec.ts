import { BadRequestException, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { PaymentWebhookController } from './payment-webhook.controller.js';
import { PaymentProviderRegistry } from '../providers/payment-provider.registry.js';
import { PaymentsService } from '../payments.service.js';
import { PaymentProvider } from '../enums/payment-provider.enum.js';

function buildProvider(name: string) {
  return {
    name,
    verifyWebhookSignature: vi.fn().mockReturnValue(true),
    parseWebhookEvent: vi.fn().mockReturnValue({
      provider: name,
      providerEventId: 'evt-1',
      eventType: 'payment.succeeded',
      transactionReference: 'txn-1',
      amount: '100.00',
      currency: 'USD',
      occurredAt: new Date('2026-12-17T00:00:00.000Z'),
      raw: {},
    }),
  };
}

function buildRequest(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    rawBody: Buffer.from('{"event":"payment.succeeded"}'),
    headers: {
      'x-webhook-signature': 'sig-1',
      ...overrides,
    },
    body: { event: 'payment.succeeded' },
  } as any;
}

describe('PaymentWebhookController', () => {
  let controller: PaymentWebhookController;
  let paymentsService: {
    findByTransactionReference: ReturnType<typeof vi.fn>;
    confirmProviderPayment: ReturnType<typeof vi.fn>;
    failProviderPayment: ReturnType<typeof vi.fn>;
  };

  beforeEach(() => {
    paymentsService = {
      findByTransactionReference: vi.fn().mockResolvedValue(null),
      confirmProviderPayment: vi.fn(),
      failProviderPayment: vi.fn(),
    };
    const registry = new PaymentProviderRegistry(
      buildProvider(PaymentProvider.ABA_PAYWAY) as any,
      buildProvider(PaymentProvider.BAKONG) as any,
      buildProvider(PaymentProvider.MANUAL) as any,
    );
    controller = new PaymentWebhookController(
      paymentsService as unknown as PaymentsService,
      registry,
    );
  });

  afterEach(() => {
    delete process.env.ABA_PAYWAY_RSA_PUBLIC_KEY;
    delete process.env.BAKONG_WEBHOOK_SECRET;
    delete process.env.PAYMENT_WEBHOOK_SECRET;
  });

  describe('resolveVerificationMaterial', () => {
    it('uses the ABA PayWay RSA public key for aba_payway', () => {
      process.env.ABA_PAYWAY_RSA_PUBLIC_KEY = 'rsa-public-key';
      process.env.PAYMENT_WEBHOOK_SECRET = 'shared-secret';

      const material = (
        controller as unknown as {
          resolveVerificationMaterial(p: string): string | undefined;
        }
      ).resolveVerificationMaterial(PaymentProvider.ABA_PAYWAY);

      expect(material).toBe('rsa-public-key');
    });

    it('prefers BAKONG_WEBHOOK_SECRET over the shared secret for bakong', () => {
      process.env.BAKONG_WEBHOOK_SECRET = 'bakong-secret';
      process.env.PAYMENT_WEBHOOK_SECRET = 'shared-secret';

      const material = (
        controller as unknown as {
          resolveVerificationMaterial(p: string): string | undefined;
        }
      ).resolveVerificationMaterial(PaymentProvider.BAKONG);

      expect(material).toBe('bakong-secret');
    });

    it('falls back to the shared secret for bakong when BAKONG_WEBHOOK_SECRET is unset', () => {
      process.env.PAYMENT_WEBHOOK_SECRET = 'shared-secret';

      const material = (
        controller as unknown as {
          resolveVerificationMaterial(p: string): string | undefined;
        }
      ).resolveVerificationMaterial(PaymentProvider.BAKONG);

      expect(material).toBe('shared-secret');
    });

    it('falls back to the shared secret for unknown providers', () => {
      process.env.PAYMENT_WEBHOOK_SECRET = 'shared-secret';

      const material = (
        controller as unknown as {
          resolveVerificationMaterial(p: string): string | undefined;
        }
      ).resolveVerificationMaterial('stripe');

      expect(material).toBe('shared-secret');
    });

    it('returns undefined when no verification material is configured', () => {
      const material = (
        controller as unknown as {
          resolveVerificationMaterial(p: string): string | undefined;
        }
      ).resolveVerificationMaterial(PaymentProvider.ABA_PAYWAY);

      expect(material).toBeUndefined();
    });
  });

  describe('handle', () => {
    it('returns 404 for an unknown provider', async () => {
      await expect(
        controller.handle('stripe', buildRequest()),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('returns 400 when the raw body is missing', async () => {
      const req = buildRequest();
      delete (req as any).rawBody;

      await expect(controller.handle('aba_payway', req)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    });

    it('returns 401 when the signature header is missing', async () => {
      const req = buildRequest();
      delete (req.headers as any)['x-webhook-signature'];

      await expect(controller.handle('aba_payway', req)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    });

    it('returns 401 when verification material is not configured (fail closed)', async () => {
      await expect(
        controller.handle('aba_payway', buildRequest()),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('returns 401 when the signature is invalid', async () => {
      process.env.ABA_PAYWAY_RSA_PUBLIC_KEY = 'rsa-public-key';
      const provider = buildProvider(PaymentProvider.ABA_PAYWAY);
      provider.verifyWebhookSignature = vi.fn().mockReturnValue(false);

      const registry = new PaymentProviderRegistry(
        provider as any,
        buildProvider(PaymentProvider.BAKONG) as any,
        buildProvider(PaymentProvider.MANUAL) as any,
      );
      const controllerWithRegistry = new PaymentWebhookController(
        paymentsService as unknown as PaymentsService,
        registry,
      );

      await expect(
        controllerWithRegistry.handle('aba_payway', buildRequest()),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('confirms a succeeded payment when the signature is valid', async () => {
      process.env.ABA_PAYWAY_RSA_PUBLIC_KEY = 'rsa-public-key';
      paymentsService.findByTransactionReference.mockResolvedValue({
        id: 'payment-1',
        paymentNumber: 'PAY-0001',
      });
      paymentsService.confirmProviderPayment.mockResolvedValue({
        paymentNumber: 'PAY-0001',
        receiptNumber: 'RCP-0001',
        status: 'SUCCEEDED',
      });

      const result = await controller.handle('aba_payway', buildRequest());

      expect(result).toEqual({
        received: true,
        outcome: 'confirmed',
        paymentNumber: 'PAY-0001',
        receiptNumber: 'RCP-0001',
        status: 'SUCCEEDED',
      });
      expect(paymentsService.confirmProviderPayment).toHaveBeenCalledWith(
        'payment-1',
        PaymentProvider.ABA_PAYWAY,
        'evt-1',
        'txn-1',
        '100.00',
        'USD',
      );
    });

    it('fails a cancelled payment when the signature is valid', async () => {
      process.env.BAKONG_WEBHOOK_SECRET = 'bakong-secret';
      const provider = buildProvider(PaymentProvider.BAKONG);
      provider.parseWebhookEvent = vi.fn().mockReturnValue({
        provider: PaymentProvider.BAKONG,
        providerEventId: 'evt-2',
        eventType: 'payment.cancelled',
        transactionReference: 'txn-2',
        amount: '50.00',
        currency: 'USD',
        occurredAt: new Date('2026-12-17T00:00:00.000Z'),
        raw: {},
      });

      const registry = new PaymentProviderRegistry(
        buildProvider(PaymentProvider.ABA_PAYWAY) as any,
        provider as any,
        buildProvider(PaymentProvider.MANUAL) as any,
      );
      const controllerWithRegistry = new PaymentWebhookController(
        paymentsService as unknown as PaymentsService,
        registry,
      );
      paymentsService.findByTransactionReference.mockResolvedValue({
        id: 'payment-2',
        paymentNumber: 'PAY-0002',
      });
      paymentsService.failProviderPayment.mockResolvedValue({
        paymentNumber: 'PAY-0002',
        status: 'CANCELLED',
      });

      const result = await controllerWithRegistry.handle('bakong', buildRequest());

      expect(result).toEqual({
        received: true,
        outcome: 'failed',
        paymentNumber: 'PAY-0002',
        status: 'CANCELLED',
      });
      expect(paymentsService.failProviderPayment).toHaveBeenCalledWith(
        'payment-2',
        PaymentProvider.BAKONG,
        'evt-2',
        'txn-2',
        '50.00',
        'USD',
      );
    });

    it('acknowledges an unknown transaction reference without failing', async () => {
      process.env.ABA_PAYWAY_RSA_PUBLIC_KEY = 'rsa-public-key';
      paymentsService.findByTransactionReference.mockResolvedValue(null);

      const result = await controller.handle('aba_payway', buildRequest());

      expect(result).toEqual({
        received: false,
        reason: 'unknown_transaction_reference',
        transactionReference: 'txn-1',
      });
    });
  });
});