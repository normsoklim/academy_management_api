import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'node:crypto';

import { PaymentsService } from '../payments.service.js';
import { PaymentMethod } from '../enums/payment-method.enum.js';
import { PaymentProvider } from '../enums/payment-provider.enum.js';
import { InitiatePaywayDto } from '../dto/initiate-payway.dto.js';
import { PaywayHashService } from './payway-hash.service.js';

import type { AuditRequestInfo } from '../../../common/request-info.js';

interface PaywayPurchaseResponse {
  checkout_url?: string;
  payway_id?: string;
  tran_id?: string;
  description?: string;
  qrString?: string;
  qrImage?: string;
  abapay_deeplink?: string;
  status?:
    | { code?: string; message?: string; tran_id?: string }
    | string;
  data?: {
    checkout_url?: string;
    payway_id?: string;
    tran_id?: string;
    description?: string;
    qrString?: string;
    qrImage?: string;
    abapay_deeplink?: string;
    [key: string]: unknown;
  };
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
 * Uses HMAC SHA-512 signing and multipart/form-data as per ABA PayWay specification.
 * API endpoint: POST /api/payment-gateway/v1/payments/purchase
 * Hash format: req_time + merchant_id + tran_id + amount + currency
 */
@Injectable()
export class AbaPaywayGatewayService {
  private readonly logger = new Logger(AbaPaywayGatewayService.name);

  constructor(
    private readonly paymentsService: PaymentsService,
    private readonly configService: ConfigService,
    private readonly hashService: PaywayHashService,
  ) {}

  async initiate(
    dto: InitiatePaywayDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    // Each checkout attempt gets its own payment. A deterministic key would
    // make a failed/rejected attempt block every later retry for the same
    // invoice, because create() returns the existing terminal payment. Callers
    // that need replay protection pass an explicit idempotencyKey.
    // The payments.idempotency_key column is varchar(100); `payway-` + a UUID
    // is 43 characters.
    const idempotencyKey = dto.idempotencyKey ?? `payway-${randomUUID()}`;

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
      const {
        transactionReference,
        checkoutUrl,
        qrString,
        qrImage,
        abapayDeeplink,
      } = await this.requestCheckout(
        payment.paymentNumber,
        dto.amount,
        payment.currency,
        dto.returnUrl,
        dto.cancelUrl,
        dto.paymentOption,
        dto.firstname,
        dto.lastname,
        dto.email,
        dto.phone,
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
        qrString,
        qrImage,
        abapayDeeplink,
        alreadyInitiated: false,
      };
    } catch (error) {
      // Release the reservation by failing the pending payment. Never let a
      // cleanup failure mask the original PayWay error.
      try {
        await this.paymentsService.reject(
          payment.id,
          actorUserId,
          'PayWay checkout initiation failed.',
          requestInfo,
        );
      } catch (rejectError) {
        this.logger.warn(
          `Could not reject payment ${payment.paymentNumber} after a failed checkout: ${
            rejectError instanceof Error ? rejectError.message : 'unknown error'
          }`,
        );
      }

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
    paymentOption?: string,
    firstname?: string,
    lastname?: string,
    email?: string,
    phone?: string,
  ): Promise<{
    transactionReference: string;
    checkoutUrl: string | null;
    qrString: string | null;
    qrImage: string | null;
    abapayDeeplink: string | null;
  }> {
    const baseUrl = this.configService.get<string>('ABA_PAYWAY_BASE_URL');
    const purchasePath = this.configService.get<string>('ABA_PAYWAY_PURCHASE_URL');
    const merchantId = this.configService.get<string>('ABA_PAYWAY_MERCHANT_ID');
    const apiKey = this.configService.get<string>('ABA_PAYWAY_API_KEY');

    if (!baseUrl || !purchasePath || !merchantId || !apiKey) {
      throw new BadRequestException(
        'PayWay configuration is incomplete.',
      );
    }

    const url = `${baseUrl}${purchasePath}`;
    const reqTime = this.hashService.formatRequestTime();
    const tranId = orderId;

    const successUrl =
      returnUrl ?? this.configService.get<string>('ABA_PAYWAY_SUCCESS_URL', '');
    const resolvedCancelUrl =
      cancelUrl ?? this.configService.get<string>('ABA_PAYWAY_CANCEL_URL', '');

    // PayWay signs every field it receives, in a fixed order. Build the
    // field map once and use it for both the hash and the form body so the
    // two can never drift apart.
    const fields = {
      req_time: reqTime,
      merchant_id: merchantId,
      tran_id: tranId,
      amount,
      firstname: firstname ?? '',
      lastname: lastname ?? '',
      email: email ?? '',
      phone: phone ?? '',
      type: 'purchase',
      payment_option: paymentOption ?? '',
      return_url: successUrl,
      cancel_url: resolvedCancelUrl,
      continue_success_url: successUrl,
      currency,
    };

    const hash = this.hashService.generatePurchaseHash(fields, apiKey);

    const formData = new FormData();
    for (const [key, value] of Object.entries(fields)) {
      if (value !== '') {
        formData.append(key, value);
      }
    }
    formData.append('hash', hash);

    const response = await fetch(url, {
      method: 'POST',
      body: formData,
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      throw new BadRequestException(
        `PayWay purchase failed with status ${response.status}.`,
      );
    }

    const payload = (await response.json()) as PaywayPurchaseResponse;

    // PayWay wraps the result in `data` on success and returns
    // `{ status: { code, message } }` on failure. Accept both the nested and
    // the flat shape so the gateway works across PayWay API versions.
    const data = payload.data ?? payload;

    const statusObject =
      typeof payload.status === 'object' && payload.status !== null
        ? payload.status
        : undefined;
    const statusCode = statusObject?.code;

    if (statusCode && statusCode !== '00') {
      throw new BadRequestException(
        `PayWay purchase rejected (${statusCode}): ${statusObject?.message ?? 'unknown error'}.`,
      );
    }

    // PayWay echoes the merchant tran_id in `status.tran_id`; `description`
    // is a human-readable result ("success"), never a transaction reference.
    const transactionReference =
      data.payway_id ?? data.tran_id ?? statusObject?.tran_id ?? orderId;
    const checkoutUrl = data.checkout_url ?? data.abapay_deeplink ?? null;
    const qrString = data.qrString ?? null;
    const qrImage = data.qrImage ?? null;
    const abapayDeeplink = data.abapay_deeplink ?? null;

    if (!transactionReference) {
      throw new BadRequestException(
        'PayWay response is missing a transaction reference.',
      );
    }

    return {
      transactionReference,
      checkoutUrl,
      qrString,
      qrImage,
      abapayDeeplink,
    };
  }

}