import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createSign } from 'node:crypto';

import { PaymentsService } from '../payments.service.js';
import { PaymentMethod } from '../enums/payment-method.enum.js';
import { PaymentProvider } from '../enums/payment-provider.enum.js';
import { InitiatePaywayDto } from '../dto/initiate-payway.dto.js';

import type { AuditRequestInfo } from '../../../common/request-info.js';

interface PaywayPurchaseResponse {
  checkoutUrl?: string;
  payWayId?: string;
  transactionId?: string;
  txnRef?: string;
  reference?: string;
  [key: string]: unknown;
}

/**
 * Outbound ABA PayWay checkout gateway.
 *
 * Flow:
 *   1. Create a PENDING payment (reserves part of the outstanding balance).
 *   2. Call the PayWay purchase API to obtain a checkout URL and transaction
 *      reference.
 *   3. Attach the provider reference to the payment.
 *
 * The payment is only SUCCEEDED once PayWay's signed callback confirms it
 * (see PaywayCallbackController). A browser returning to the success URL is
 * never treated as proof of payment. If the purchase call fails, the pending
 * payment is rejected so its reservation is released.
 *
 * The exact request/response field names and the outbound request signing
 * scheme must be confirmed against the official PayWay sandbox contract before
 * going live; this implementation uses the common v1 shape and RSA-SHA256
 * signing over the JSON body.
 */
@Injectable()
export class AbaPaywayGatewayService {
  private readonly logger = new Logger(AbaPaywayGatewayService.name);

  constructor(
    private readonly paymentsService: PaymentsService,
    private readonly configService: ConfigService,
  ) {}

  async initiate(
    dto: InitiatePaywayDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    const idempotencyKey =
      dto.idempotencyKey ??
      `payway-${actorUserId}-${dto.enrollmentId ?? 'invoice'}-${dto.invoiceId}-${dto.amount}`;

    const payment = await this.paymentsService.create(
      {
        ...(dto.enrollmentId ? { enrollmentId: dto.enrollmentId } : {}),
        invoiceId: dto.invoiceId,
        amount: dto.amount,
        method: dto.method ?? PaymentMethod.KHQR,
        provider: PaymentProvider.ABA_PAYWAY,
        idempotencyKey,
      },
      actorUserId,
      requestInfo,
    );

    // Idempotent replay: if a provider reference is already attached, return
    // the existing checkout instead of calling PayWay again.
    if (payment.transactionReference) {
      return {
        paymentId: payment.id,
        paymentNumber: payment.paymentNumber,
        status: payment.status,
        transactionReference: payment.transactionReference,
        checkoutUrl: null,
        alreadyInitiated: true,
      };
    }

    try {
      const { transactionReference, checkoutUrl } = await this.requestCheckout(
        payment.paymentNumber,
        dto.amount,
        payment.currency,
        dto.returnUrl,
        dto.cancelUrl,
      );

      await this.paymentsService.attachProviderReference(
        payment.id,
        transactionReference,
        requestInfo,
      );

      return {
        paymentId: payment.id,
        paymentNumber: payment.paymentNumber,
        status: payment.status,
        transactionReference,
        checkoutUrl,
        alreadyInitiated: false,
      };
    } catch (error) {
      // Release the reservation by failing the pending payment.
      await this.paymentsService.reject(
        payment.id,
        actorUserId,
        'PayWay checkout initiation failed.',
        requestInfo,
      );

      this.logger.error(
        `PayWay checkout initiation failed for payment ${payment.paymentNumber}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );

      throw new BadRequestException(
        `Failed to initiate PayWay checkout: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
    }
  }

  private async requestCheckout(
    orderId: string,
    amount: string,
    currency: string,
    returnUrl?: string,
    cancelUrl?: string,
  ): Promise<{ transactionReference: string; checkoutUrl: string }> {
    const purchaseUrl = this.configService.get<string>('ABA_PAYWAY_PURCHASE_URL');
    const merchantId = this.configService.get<string>('ABA_PAYWAY_MERCHANT_ID');
    const privateKey = this.configService.get<string>('ABA_PAYWAY_RSA_PRIVATE_KEY');

    if (!purchaseUrl || !merchantId) {
      throw new BadRequestException(
        'PayWay purchase URL or merchant ID is not configured.',
      );
    }

    const body: Record<string, unknown> = {
      merchant_id: merchantId,
      amount,
      currency,
      order_id: orderId,
      return_url:
        returnUrl ?? this.configService.get<string>('ABA_PAYWAY_SUCCESS_URL'),
      cancel_url:
        cancelUrl ?? this.configService.get<string>('ABA_PAYWAY_CANCEL_URL'),
    };

    const signature = this.signRequest(body, privateKey);

    const response = await fetch(purchaseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(signature ? { 'X-Signature': signature } : {}),
      },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      throw new BadRequestException(
        `PayWay purchase failed with status ${response.status}.`,
      );
    }

    const payload = (await response.json()) as PaywayPurchaseResponse;
    const transactionReference =
      payload.payWayId ??
      payload.transactionId ??
      payload.txnRef ??
      payload.reference;
    const checkoutUrl = payload.checkoutUrl;

    if (!transactionReference || !checkoutUrl) {
      throw new BadRequestException(
        'PayWay response is missing a transaction reference or checkout URL.',
      );
    }

    return { transactionReference, checkoutUrl };
  }

  private signRequest(
    body: Record<string, unknown>,
    privateKey?: string,
  ): string {
    if (!privateKey) {
      return '';
    }

    const signer = createSign('RSA-SHA256');
    signer.update(JSON.stringify(body));
    signer.end();

    return signer.sign(privateKey, 'base64');
  }
}