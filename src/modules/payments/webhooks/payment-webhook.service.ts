import {
  BadRequestException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';

import { PaymentsService } from '../payments.service.js';
import { PaymentProviderRegistry } from '../providers/payment-provider.registry.js';
import { PaymentProviderWebhookEvent } from '../providers/payment-provider.interface.js';

/**
 * Core webhook processing logic, extracted from the HTTP controller so it can
 * be reused by the test-only simulation endpoint without depending on a
 * controller instance.
 *
 * The flow is identical to the production webhook path:
 *   1. resolve the provider
 *   2. verify the HMAC signature over the raw body (fail closed)
 *   3. parse the provider event
 *   4. look up the payment by transaction reference
 *   5. confirm or fail the payment
 */
@Injectable()
export class PaymentWebhookService {
  constructor(
    private readonly paymentsService: PaymentsService,
    private readonly providerRegistry: PaymentProviderRegistry,
  ) {}

  async processWebhook(
    provider: string,
    rawBody: Buffer | undefined,
    signature: string | undefined,
    parsedBody: unknown,
  ): Promise<unknown> {
    const resolved = this.providerRegistry.get(provider);

    if (!resolved) {
      throw new NotFoundException(`Unknown payment provider: ${provider}.`);
    }

    if (!rawBody) {
      // Without the raw body the HMAC cannot be verified, so the request is
      // rejected rather than processed on a re-serialized body.
      throw new BadRequestException(
        'Raw request body is required for webhook signature verification.',
      );
    }

    if (!signature) {
      throw new UnauthorizedException('Missing webhook signature.');
    }

    const verificationMaterial = this.resolveVerificationMaterial(provider);

    if (!verificationMaterial) {
      // Fail closed: never accept webhooks when no verification material is
      // configured for the provider.
      throw new UnauthorizedException(
        `Webhook verification material is not configured for provider: ${provider}.`,
      );
    }

    if (!resolved.verifyWebhookSignature(rawBody, signature, verificationMaterial)) {
      throw new UnauthorizedException('Invalid webhook signature.');
    }

    let event: PaymentProviderWebhookEvent;

    try {
      event = resolved.parseWebhookEvent(parsedBody);
    } catch (error) {
      throw new BadRequestException(
        `Malformed webhook payload: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }

    // Resolve the recorded payment by the provider transaction reference.
    // The payment lookup is intentionally done outside the service's locking
    // helpers; the service re-reads and locks the payment under its own
    // transaction before applying any state change.
    const payment = await this.paymentsService.findByTransactionReference(
      event.transactionReference,
    );

    if (!payment) {
      // Unknown reference: acknowledge so the provider does not retry forever,
      // but surface it in the response for monitoring.
      return {
        received: false,
        reason: 'unknown_transaction_reference',
        transactionReference: event.transactionReference,
      };
    }

    if (event.eventType === 'payment.succeeded') {
      const confirmed = await this.paymentsService.confirmProviderPayment(
        payment.id,
        event.provider,
        event.providerEventId,
        event.transactionReference,
        event.amount,
        event.currency,
      );

      return {
        received: true,
        outcome: 'confirmed',
        paymentNumber: confirmed.paymentNumber,
        receiptNumber: confirmed.receiptNumber,
        status: confirmed.status,
      };
    }

    // payment.cancelled
    if (event.eventType === 'payment.cancelled') {
      const cancelled = await this.paymentsService.cancelProviderPayment(
        payment.id,
        event.provider,
        event.providerEventId,
        event.transactionReference,
        event.amount,
        event.currency,
      );

      return {
        received: true,
        outcome: 'cancelled',
        paymentNumber: cancelled.paymentNumber,
        status: cancelled.status,
      };
    }

    // payment.failed
    const failed = await this.paymentsService.failProviderPayment(
      payment.id,
      event.provider,
      event.providerEventId,
      event.transactionReference,
      event.amount,
      event.currency,
    );

    return {
      received: true,
      outcome: 'failed',
      paymentNumber: failed.paymentNumber,
      status: failed.status,
    };
  }

  /**
   * Resolves the verification material (secret or public key) that the
   * provider uses to sign its webhooks. Each provider uses a different
   * mechanism: ABA PayWay signs with an RSA key pair (verified with the
   * merchant public key), while Bakong uses an HMAC shared secret.
   */
  private resolveVerificationMaterial(provider: string): string | undefined {
    switch (provider.toLowerCase()) {
      case 'aba_payway':
        return process.env.ABA_PAYWAY_RSA_PUBLIC_KEY;
      case 'bakong':
        return process.env.BAKONG_WEBHOOK_SECRET ?? process.env.PAYMENT_WEBHOOK_SECRET;
      default:
        return process.env.PAYMENT_WEBHOOK_SECRET;
    }
  }
}