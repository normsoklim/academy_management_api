import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { BakongKHQR, IndividualInfo, khqrData } from 'bakong-khqr';
import * as QRCode from 'qrcode';
import { randomUUID } from 'node:crypto';
import { fetch } from 'undici';

import { PaymentsService } from './payments.service.js';
import { PaymentProvider } from './enums/payment-provider.enum.js';
import { PaymentStatus } from './enums/payment-status.enum.js';

import type { AuditRequestInfo } from '../../common/request-info.js';

/** Result of checking a Bakong transaction by MD5. */
export interface BakongTransactionCheckResult {
  md5: string;
  status: 'pending' | 'success' | 'failed' | 'cancelled';
  amount?: string;
  currency?: string;
  transactionId?: string;
  paidAt?: string;
  raw: unknown;
}

/** Result returned when a KHQR code is generated for a payment. */
export interface BakongQrResult {
  paymentId: string;
  paymentNumber: string;
  amount: string;
  currency: string;
  merchantId: string;
  merchantName: string;
  merchantCity: string;
  transactionId: string;
  qrString: string;
  qrImage: string;
  md5: string;
  expiresAt: string;
}

/**
 * Generates a dynamic KHQR code for a pending Bakong payment.
 *
 * The QR is a real EMVCo KHQR payload produced by the official `bakong-khqr`
 * SDK: it carries the merchant account, merchant name/city, the exact amount
 * and currency, a unique transaction reference (bill number) and an expiry
 * timestamp, and ends with a CRC16 checksum. The SDK also returns the MD5 of
 * the QR string, which is what Bakong uses to verify the transaction
 * server-side. The QR image is rendered server-side with the `qrcode` package
 * and returned as a data URL so the client can display it for scanning.
 */
@Injectable()
export class BakongQrService {
  private readonly logger = new Logger(BakongQrService.name);

  constructor(
    private readonly paymentsService: PaymentsService,
    private readonly configService: ConfigService,
  ) {}

  async generate(
    paymentId: string,
    actorUserId: string,
    _requestInfo: AuditRequestInfo = {},
  ): Promise<BakongQrResult> {
    if (this.configService.get<string>('NODE_ENV') === 'production') {
      throw new ForbiddenException(
        'Bakong QR generation is disabled in production.',
      );
    }

    const payment = await this.paymentsService.findOne(paymentId, actorUserId);

    if (payment.provider !== PaymentProvider.BAKONG) {
      throw new BadRequestException(
        `Payment ${payment.paymentNumber} is not a Bakong payment (provider: ${payment.provider}).`,
      );
    }

    if (
      payment.status !== PaymentStatus.PENDING &&
      payment.status !== PaymentStatus.PROCESSING
    ) {
      throw new BadRequestException(
        `Payment ${payment.paymentNumber} is ${payment.status} and cannot generate a QR code.`,
      );
    }

    const merchantId =
      this.configService.get<string>('BAKONG_MERCHANT_ID') ??
      this.configService.get<string>('BAKONG_ACCOUNT_ID') ??
      '';

    if (!merchantId) {
      throw new BadRequestException(
        'BAKONG_MERCHANT_ID / BAKONG_ACCOUNT_ID is not configured.',
      );
    }

    const merchantName =
      this.configService.get<string>('BAKONG_MERCHANT_NAME') ?? 'Academy';
    const merchantCity =
      this.configService.get<string>('BAKONG_MERCHANT_CITY') ?? 'PHNOM PENH';
    const currency =
      this.configService.get<string>('BAKONG_CURRENCY') ??
      payment.currency ??
      'USD';
    const expiryMinutes = Number(
      this.configService.get<string>('BAKONG_QR_EXPIRY_MINUTES') ?? 15,
    );

    // A unique transaction reference per QR attempt. Reuse the payment's
    // existing reference when present so the QR stays stable across refreshes.
    const transactionId =
      payment.transactionReference ??
      `BK${randomUUID().replace(/-/g, '').slice(0, 20).toUpperCase()}`;

    // Persist the transaction reference so the webhook pipeline can match this
    // payment by reference when the provider callback arrives.
    // attachProviderReference is idempotent and requires PENDING status.
    if (!payment.transactionReference) {
      if (payment.status !== PaymentStatus.PENDING) {
        throw new BadRequestException(
          `Payment ${payment.paymentNumber} is ${payment.status} and has no transaction reference; cannot generate a QR.`,
        );
      }

      await this.paymentsService.attachProviderReference(
        payment.id,
        transactionId,
        _requestInfo,
      );
    }

    const expiresAt = new Date(Date.now() + expiryMinutes * 60_000);

    const { qrString, md5 } = this.buildKhqr({
      merchantId,
      merchantName,
      merchantCity,
      amount: payment.amount,
      currency,
      transactionId,
      expiresAt,
    });

    const qrImage = await QRCode.toDataURL(qrString, {
      errorCorrectionLevel: 'M',
      margin: 2,
      width: 320,
    });

    // Persist the MD5 on the payment so the scheduled job can look it up
    // and verify the transaction status via Bakong's check_transaction_by_md5 API.
    await this.paymentsService.updateBakongMd5(payment.id, md5);

    this.logger.log(
      `Generated KHQR for payment ${payment.paymentNumber} ` +
        `(transaction ${transactionId}, md5 ${md5}, expires ${expiresAt.toISOString()}).`,
    );

    return {
      paymentId: payment.id,
      paymentNumber: payment.paymentNumber,
      amount: payment.amount,
      currency: payment.currency,
      merchantId,
      merchantName,
      merchantCity,
      transactionId,
      qrString,
      qrImage,
      md5,
      expiresAt: expiresAt.toISOString(),
    };
  }

  /**
   * Checks a Bakong transaction status by MD5 using Bakong's
   * check_transaction_by_md5 API.
   *
   * Bakong's API endpoint is configurable via BAKONG_CHECK_TRANSACTION_URL
   * (defaults to https://api.bakong.gov.kh/v1/check_transaction_by_md5).
   * The request is signed with BAKONG_API_KEY if configured.
   */
  async checkTransactionByMd5(md5: string): Promise<BakongTransactionCheckResult> {
    const checkUrl =
      this.configService.get<string>('BAKONG_CHECK_TRANSACTION_URL') ??
      'https://api.bakong.gov.kh/v1/check_transaction_by_md5';

    const apiKey =
      this.configService.get<string>('BAKONG_API_TOKEN') ??
      this.configService.get<string>('BAKONG_API_KEY');

    const body = JSON.stringify({ md5 });
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };

    if (apiKey) {
      headers['Authorization'] = `Bearer ${apiKey}`;
    }

    let response: any;

    try {
      response = await fetch(checkUrl, {
        method: 'POST',
        headers,
        body,
      });
    } catch (error) {
      // Bakong API is not reachable (e.g. wrong URL in .env, network down,
      // or API not yet configured). Return pending so the frontend keeps
      // polling without getting a 500 error.
      this.logger.warn(
        `Bakong check transaction API unreachable (${checkUrl}): ${
          error instanceof Error ? error.message : 'unknown error'
        }. Returning pending status.`,
      );

      return {
        md5,
        status: 'pending',
        raw: { error: 'api_unreachable' },
      };
    }

    if (!response.ok) {
      // Bakong API returned an error (e.g. 404 if endpoint not configured,
      // or transaction not found). Return pending so the frontend keeps
      // polling without getting a 500 error.
      let errorBody: unknown;
      try {
        errorBody = await response.json();
      } catch {
        errorBody = await response.text();
      }

      this.logger.warn(
        `Bakong check transaction API returned ${response.status} for MD5 ${md5}. Body: ${JSON.stringify(errorBody)}. Returning pending status.`,
      );

      return {
        md5,
        status: 'pending',
        raw: { error: `api_returned_${response.status}`, body: errorBody },
      };
    }

    const data = (await response.json()) as Record<string, unknown>;

    // Normalize Bakong's response into a common shape.
    // Bakong's actual response format may vary; adjust the field mapping
    // below to match the real API documentation.
    const dataObj = data.data as Record<string, unknown> | undefined;
    const statusRaw =
      (data.status as string | undefined) ??
      dataObj?.status ??
      dataObj?.transaction_status ??
      'pending';

    let status: BakongTransactionCheckResult['status'] = 'pending';
    const statusStr = String(statusRaw).toLowerCase();
    if (
      statusStr.includes('success') ||
      statusStr.includes('paid') ||
      statusStr.includes('completed')
    ) {
      status = 'success';
    } else if (statusStr.includes('fail') || statusStr.includes('cancel')) {
      status = 'failed';
    }

    const asString = (v: unknown): string | undefined =>
      typeof v === 'string' ? v : undefined;

    return {
      md5,
      status,
      amount: asString(data.amount) ?? asString(dataObj?.amount),
      currency: asString(data.currency) ?? asString(dataObj?.currency),
      transactionId:
        asString(data.transaction_id) ?? asString(dataObj?.transaction_id),
      paidAt: asString(data.paid_at) ?? asString(dataObj?.paid_at),
      raw: data,
    };
  }

  /**
   * Scheduled job that automatically checks all pending Bakong payments
   * by MD5 using Bakong's check_transaction_by_md5 API.
   *
   * Runs every 5 minutes. For each pending Bakong payment with a stored
   * bakongMd5, it calls Bakong's API and confirms the payment if the
   * transaction has succeeded.
   *
   * Disabled in production unless BAKONG_AUTO_VERIFY=true is set, since
   * production should rely on signed webhooks from Bakong instead.
   */
  @Cron(CronExpression.EVERY_5_MINUTES, {
    name: 'bakong-md5-auto-verify',
  })
  async autoVerifyPendingBakongPayments(): Promise<void> {
    const autoVerifyEnabled =
      this.configService.get<boolean>('BAKONG_AUTO_VERIFY') === true;

    if (!autoVerifyEnabled) {
      return;
    }

    const payments =
      await this.paymentsService.findPendingBakongPaymentsWithMd5();

    for (const payment of payments) {
      try {
        if (!payment.bakongMd5) continue;

        const result = await this.checkTransactionByMd5(payment.bakongMd5);

        if (result.status === 'success' && payment.transactionReference) {
          await this.paymentsService.confirmProviderPayment(
            payment.id,
            PaymentProvider.BAKONG,
            result.transactionId ?? payment.transactionReference,
            payment.transactionReference,
            result.amount ?? payment.amount,
            result.currency ?? payment.currency,
          );

          this.logger.log(
            `Auto-verified payment ${payment.paymentNumber} via Bakong MD5 check (${payment.bakongMd5}).`,
          );
        }
      } catch (error) {
        this.logger.error(
          `Failed to auto-verify payment ${payment.id}: ${
            error instanceof Error ? error.message : 'unknown error'
          }`,
        );
        // Continue with other payments; don't let one failure stop the job.
      }
    }
  }

  /**
   * Builds a real EMVCo KHQR payload with the official `bakong-khqr` SDK.
   *
   * The SDK requires an `expirationTimestamp` (13-digit epoch milliseconds)
   * for dynamic QR codes (amount > 0) and returns both the KHQR string and
   * its MD5 hash. The MD5 is what Bakong's `check_transaction_by_md5` API
   * uses to verify the payment server-side.
   */
  private buildKhqr(params: {
    merchantId: string;
    merchantName: string;
    merchantCity: string;
    amount: string;
    currency: string;
    transactionId: string;
    expiresAt: Date;
  }): { qrString: string; md5: string } {
    const {
      merchantId,
      merchantName,
      merchantCity,
      amount,
      currency,
      transactionId,
      expiresAt,
    } = params;

    const currencyCode =
      currency.toUpperCase() === 'USD'
        ? khqrData.currency.usd
        : khqrData.currency.khr;

    const info = new IndividualInfo(merchantId, merchantName, merchantCity, {
      currency: currencyCode,
      amount: Number(amount),
      billNumber: transactionId,
      expirationTimestamp: expiresAt.getTime(),
      merchantCategoryCode: '5999',
    });

    const response = new BakongKHQR().generateIndividual(info);

    if (!response.data || response.status.code !== 0) {
      throw new BadRequestException(
        `Failed to generate KHQR: ${response.status.message ?? 'unknown error'}`,
      );
    }

    return { qrString: response.data.qr, md5: response.data.md5 };
  }
}