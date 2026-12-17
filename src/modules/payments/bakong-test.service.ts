import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, randomUUID } from 'node:crypto';

import { PaymentsService } from './payments.service.js';
import { PaymentWebhookService } from './webhooks/payment-webhook.service.js';
import { PaymentProvider } from './enums/payment-provider.enum.js';
import {
  BakongSimulatedEventType,
  SimulateBakongWebhookDto,
} from './bakong-test.dto.js';

import type { AuditRequestInfo } from '../../common/request-info.js';

/** Result shape returned by the webhook pipeline after a simulated event. */
export interface SimulatedWebhookResult {
  received: boolean;
  outcome?: string;
  paymentNumber?: string;
  receiptNumber?: string | null;
  status?: string;
  reason?: string;
  transactionReference?: string;
}

/**
 * Test-only helper that simulates a genuine Bakong webhook for a payment.
 *
 * It builds a provider-shaped payload, signs it with `BAKONG_WEBHOOK_SECRET`
 * using HMAC-SHA256, and feeds the exact raw body through the real webhook
 * controller (`PaymentWebhookController.handle`). That exercises the full
 * production path — signature verification, event parsing, transaction
 * lookup, and the confirm/fail state transition — without exposing the secret
 * to the browser.
 *
 * This endpoint must never be enabled in production: it lets an authenticated
 * user forge provider confirmations. It is hard-disabled when
 * `NODE_ENV=production`.
 */
@Injectable()
export class BakongTestService {
  private readonly logger = new Logger(BakongTestService.name);

  constructor(
    private readonly paymentsService: PaymentsService,
    private readonly webhookService: PaymentWebhookService,
    private readonly configService: ConfigService,
  ) {}

  async simulate(
    dto: SimulateBakongWebhookDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<SimulatedWebhookResult> {
    if (this.configService.get<string>('NODE_ENV') === 'production') {
      throw new ForbiddenException(
        'Bakong test webhook simulation is disabled in production.',
      );
    }

    const payment = await this.paymentsService.findOne(dto.paymentId, actorUserId);

    if (payment.provider !== PaymentProvider.BAKONG) {
      throw new BadRequestException(
        `Payment ${payment.paymentNumber} is not a Bakong payment (provider: ${payment.provider}).`,
      );
    }

    if (!payment.transactionReference) {
      throw new BadRequestException(
        `Payment ${payment.paymentNumber} has no transaction reference; cannot simulate a webhook for it.`,
      );
    }

    const eventType = this.mapEventType(dto.eventType);
    const payload = {
      providerEventId: `test-${randomUUID()}`,
      transactionReference: payment.transactionReference,
      amount: payment.amount,
      currency: payment.currency,
      eventType,
      paidAt: new Date().toISOString(),
    };

    const rawBody = JSON.stringify(payload);
    const secret = this.resolveWebhookSecret();

    if (!secret) {
      throw new BadRequestException(
        'BAKONG_WEBHOOK_SECRET is not configured; cannot sign a test webhook.',
      );
    }

    const signature = createHmac('sha256', secret).update(rawBody).digest('hex');

    this.logger.log(
      `Simulating Bakong ${eventType} webhook for payment ${payment.paymentNumber} ` +
        `(${payment.transactionReference}) as ${actorUserId}.`,
    );

    // Feed the exact raw body and signature through the real webhook pipeline
    // (signature verification, event parsing, transaction lookup, state change).
    const result = await this.webhookService.processWebhook(
      PaymentProvider.BAKONG,
      Buffer.from(rawBody, 'utf8'),
      signature,
      payload,
    );

    return result as SimulatedWebhookResult;
  }

  private mapEventType(eventType: BakongSimulatedEventType): string {
    switch (eventType) {
      case BakongSimulatedEventType.SUCCESS:
        return 'payment.succeeded';
      case BakongSimulatedEventType.FAILED:
        return 'payment.failed';
      case BakongSimulatedEventType.CANCELLED:
        return 'payment.cancelled';
      default:
        throw new BadRequestException(
          `Unsupported simulated event type: ${eventType}`,
        );
    }
  }

  /**
   * Mirrors `PaymentWebhookController.resolveVerificationMaterial` for Bakong
   * so the test signature always matches the secret the webhook verifies with.
   */
  private resolveWebhookSecret(): string | undefined {
    return (
      process.env.BAKONG_WEBHOOK_SECRET ??
      this.configService.get<string>('BAKONG_WEBHOOK_SECRET') ??
      process.env.PAYMENT_WEBHOOK_SECRET
    );
  }
}