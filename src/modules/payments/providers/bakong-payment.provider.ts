import { createHmac, timingSafeEqual } from 'node:crypto';

import { BadRequestException } from '@nestjs/common';

import type {
  PaymentProvider,
  PaymentProviderEventType,
  PaymentProviderWebhookEvent,
} from './payment-provider.interface.js';

/**
 * Development stub for the Bakong / KHQR provider.
 *
 * Real Bakong integration must:
 *  - verify the provider's signed webhook (HMAC or mTLS) using the official
 *    Bakong webhook documentation,
 *  - validate the transaction reference and amount against Bakong's API,
 *  - handle duplicate deliveries idempotently.
 *
 * This stub verifies an HMAC-SHA256 signature over the raw body and parses a
 * generic event shape so the webhook pipeline can be exercised end-to-end
 * without live credentials. Replace `parseWebhookEvent` and
 * `verifyWebhookSignature` with the official Bakong contract before going
 * live.
 */
export class BakongPaymentProvider implements PaymentProvider {
  readonly name = 'bakong';

  verifyWebhookSignature(
    rawBody: Buffer,
    signature: string | undefined,
    secret: string,
  ): boolean {
    if (!signature) {
      return false;
    }

    const expected = createHmac('sha256', secret).update(rawBody).digest('hex');
    const expectedBuffer = Buffer.from(expected, 'utf8');
    const signatureBuffer = Buffer.from(signature, 'utf8');

    if (expectedBuffer.length !== signatureBuffer.length) {
      return false;
    }

    return timingSafeEqual(expectedBuffer, signatureBuffer);
  }

  parseWebhookEvent(payload: unknown): PaymentProviderWebhookEvent {
    if (typeof payload !== 'object' || payload === null) {
      throw new BadRequestException('Webhook payload must be an object.');
    }

    const event = payload as Record<string, unknown>;
    const data = (event.data ?? event) as Record<string, unknown>;

    const providerEventId =
      this.readString(data, 'providerEventId') ??
      this.readString(data, 'eventId') ??
      this.readString(data, 'transactionId');

    const transactionReference =
      this.readString(data, 'transactionReference') ??
      this.readString(data, 'reference') ??
      this.readString(data, 'transactionId');

    const amount = this.readString(data, 'amount');
    const currency = this.readString(data, 'currency') ?? 'USD';

    const eventTypeRaw =
      this.readString(data, 'eventType') ??
      this.readString(data, 'status') ??
      'payment.succeeded';

    const eventType = this.normalizeEventType(eventTypeRaw);

    if (!providerEventId || !transactionReference || !amount) {
      throw new BadRequestException(
        'Bakong webhook is missing providerEventId, transactionReference, or amount.',
      );
    }

    return {
      provider: this.name,
      providerEventId,
      eventType,
      transactionReference,
      amount,
      currency,
      occurredAt:
        this.readString(data, 'paidAt') ??
        this.readString(data, 'timestamp') ??
        null,
      raw: event,
    };
  }

  private normalizeEventType(raw: string): PaymentProviderEventType {
    switch (raw.toLowerCase()) {
      case 'payment.succeeded':
      case 'success':
      case 'succeeded':
        return 'payment.succeeded';
      case 'payment.failed':
      case 'failed':
        return 'payment.failed';
      case 'payment.cancelled':
      case 'cancelled':
      case 'canceled':
        return 'payment.cancelled';
      default:
        throw new BadRequestException(
          `Unsupported Bakong event type: ${raw}`,
        );
    }
  }

  private readString(
    source: Record<string, unknown>,
    key: string,
  ): string | null {
    const value = source[key];
    return typeof value === 'string' && value.length > 0 ? value : null;
  }
}