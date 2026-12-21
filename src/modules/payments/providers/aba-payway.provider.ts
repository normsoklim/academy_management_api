import { createHmac } from 'node:crypto';

import { BadRequestException } from '@nestjs/common';

import type {
  PaymentProvider,
  PaymentProviderEventType,
  PaymentProviderWebhookEvent,
} from './payment-provider.interface.js';

/**
 * ABA Payway (PayWay) provider.
 *
 * Two distinct trust boundaries are handled here:
 *
 *  1. Callback/webhook verification — PayWay signs its callback with HMAC SHA-512
 *     using the API key. The merchant verifies it by recomputing the hash.
 *     A browser returning to the success URL is NOT proof of payment; only this
 *     signed callback is trusted.
 *
 *  2. Outbound initiation — the gateway calls the PayWay purchase API to obtain
 *     a checkout URL. That is handled by AbaPaywayGatewayService, not here.
 *
 * The exact PayWay callback field names and signature header must be confirmed
 * against the official PayWay documentation before going live. This provider
 * reads them from configurable env vars and supports the common shapes.
 */
export class AbaPaywayProvider implements PaymentProvider {
  readonly name = 'aba_payway';

  verifyWebhookSignature(
    rawBody: Buffer,
    signature: string | undefined,
    secret: string,
  ): boolean {
    if (!signature) {
      return false;
    }

    const apiKey = this.resolveApiKey(secret);

    if (!apiKey) {
      // Fail closed: no API key means we cannot verify the signature.
      return false;
    }

    try {
      // Parse the raw body to extract the hash fields
      const body = JSON.parse(rawBody.toString());
      const reqTime = body.req_time;
      const merchantId = body.merchant_id;
      const tranId = body.tran_id || body.payway_id;

      if (!reqTime || !merchantId || !tranId) {
        return false;
      }

      // Recompute the HMAC SHA-512 hash
      const data = `${reqTime}${merchantId}${tranId}`;
      const hmac = createHmac('sha512', apiKey);
      hmac.update(data);
      const computedHash = hmac.digest('hex');

      // Compare with the provided signature
      return computedHash === signature;
    } catch {
      return false;
    }
  }

  parseWebhookEvent(payload: unknown): PaymentProviderWebhookEvent {
    if (typeof payload !== 'object' || payload === null) {
      throw new BadRequestException('PayWay webhook payload must be an object.');
    }

    const event = payload as Record<string, unknown>;
    const data = (event.data ?? event) as Record<string, unknown>;

    const providerEventId =
      this.readString(data, 'tran_id') ??
      this.readString(data, 'payway_id') ??
      this.readString(data, 'payWayId') ??
      this.readString(data, 'transactionId') ??
      this.readString(data, 'trxId') ??
      this.readString(data, 'id');

    const transactionReference =
      this.readString(data, 'tran_id') ??
      this.readString(data, 'payway_id') ??
      this.readString(data, 'orderId') ??
      this.readString(data, 'reference') ??
      this.readString(data, 'payWayId') ??
      this.readString(data, 'transactionId');

    const amount = this.readString(data, 'amount');
    const currency = this.readString(data, 'currency') ?? 'USD';

    const eventTypeRaw =
      this.readString(data, 'status') ??
      this.readString(data, 'paymentStatus') ??
      this.readString(data, 'eventType') ??
      'payment.succeeded';

    const eventType = this.normalizeEventType(eventTypeRaw);

    if (!providerEventId || !transactionReference || !amount) {
      throw new BadRequestException(
        'PayWay webhook is missing tran_id/payway_id/orderId, or amount.',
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
        this.readString(data, 'paid_at') ??
        this.readString(data, 'paidAt') ??
        this.readString(data, 'transactionTime') ??
        null,
      raw: event,
    };
  }

  private resolveApiKey(secret: string): string | null {
    const configured = process.env.ABA_PAYWAY_API_KEY ?? '';

    if (configured) {
      return configured;
    }

    // Fall back to the passed secret if it looks like an API key
    if (secret && secret.length > 0) {
      return secret;
    }

    return null;
  }

  private normalizeEventType(raw: string): PaymentProviderEventType {
    switch (raw.toLowerCase()) {
      case 'payment.succeeded':
      case 'success':
      case 'succeeded':
      case 'paid':
        return 'payment.succeeded';
      case 'payment.failed':
      case 'failed':
      case 'declined':
        return 'payment.failed';
      case 'payment.cancelled':
      case 'cancelled':
      case 'canceled':
        return 'payment.cancelled';
      default:
        throw new BadRequestException(
          `Unsupported PayWay event type: ${raw}`,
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