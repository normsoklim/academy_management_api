import {
  BadRequestException,
  Controller,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Req,
  UnauthorizedException,
} from '@nestjs/common';
import { Request } from 'express';

import { PaymentsService } from '../payments.service.js';
import { PaymentProviderRegistry } from '../providers/payment-provider.registry.js';
import { PaymentProviderWebhookEvent } from '../providers/payment-provider.interface.js';
import { PaymentProvider } from '../enums/payment-provider.enum.js';

/**
 * Provider webhook endpoint.
 *
 * This controller is intentionally unauthenticated: the caller is the payment
 * provider (Bakong, a bank gateway, etc.), not a user. Trust is established by
 * verifying the provider's HMAC signature over the raw request body before any
 * state change. A browser-supplied "success" value is never accepted here.
 *
 * Route: POST /api/v1/webhooks/:provider
 *
 * The signature header is read from `x-webhook-signature`. Production
 * integrations should map each provider's documented header name here.
 */
@Controller('webhooks')
export class PaymentWebhookController {
  constructor(
    private readonly paymentsService: PaymentsService,
    private readonly providerRegistry: PaymentProviderRegistry,
  ) {}

  @Post(':provider')
  @HttpCode(200)
  async handle(
    @Param('provider') provider: string,
    @Req() req: Request & { rawBody?: Buffer },
  ) {
    const resolved = this.providerRegistry.get(provider);

    if (!resolved) {
      throw new NotFoundException(`Unknown payment provider: ${provider}.`);
    }

    const rawBody = req.rawBody;

    if (!rawBody) {
      // Without the raw body the HMAC cannot be verified, so the request is
      // rejected rather than processed on a re-serialized body.
      throw new BadRequestException(
        'Raw request body is required for webhook signature verification.',
      );
    }

    const signature = this.readSignatureHeader(req);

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
      event = resolved.parseWebhookEvent(req.body);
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

    // payment.failed / payment.cancelled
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
      case PaymentProvider.ABA_PAYWAY:
        return process.env.ABA_PAYWAY_RSA_PUBLIC_KEY;
      case PaymentProvider.BAKONG:
        return process.env.BAKONG_WEBHOOK_SECRET ?? process.env.PAYMENT_WEBHOOK_SECRET;
      default:
        return process.env.PAYMENT_WEBHOOK_SECRET;
    }
  }

  private readSignatureHeader(req: Request): string | undefined {
    const header =
      req.headers['x-webhook-signature'] ??
      req.headers['x-signature'] ??
      req.headers['x-payway-signature'] ??
      req.headers['signature'];

    return Array.isArray(header) ? header[0] : header;
  }
}
