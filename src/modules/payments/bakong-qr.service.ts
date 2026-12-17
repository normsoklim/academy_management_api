import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { BakongKHQR, IndividualInfo, khqrData } from 'bakong-khqr';
import * as QRCode from 'qrcode';
import { randomUUID } from 'node:crypto';

import { PaymentsService } from './payments.service.js';
import { PaymentProvider } from './enums/payment-provider.enum.js';
import { PaymentStatus } from './enums/payment-status.enum.js';

import type { AuditRequestInfo } from '../../common/request-info.js';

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

    this.logger.log(
      `Generated KHQR for payment ${payment.paymentNumber} ` +
        `(transaction ${transactionId}, expires ${expiresAt.toISOString()}).`,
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