import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { PaywayHashService } from './payway-hash.service.js';

export interface CheckTransactionResponse {
  /** API envelope status: `{ code: '00', message: 'Success!' }` on success. */
  status?: string | { code?: string; message?: string; tran_id?: string };
  /** Payment outcome reported by PayWay: APPROVED, PENDING, DECLINED, ... */
  payment_status?: string;
  /** 0 = approved, 1 = declined, 2 = pending, ... */
  payment_status_code?: number;
  tran_id?: string;
  amount?: string;
  total_amount?: string | number;
  currency?: string;
  payment_currency?: string;
  description?: string | null;
  apv?: string;
  paid_at?: string;
  transaction_date?: string;
  data?: {
    status?: string;
    payment_status?: string;
    payment_status_code?: number;
    tran_id?: string;
    amount?: string;
    total_amount?: string | number;
    currency?: string;
    payment_currency?: string;
    description?: string | null;
    apv?: string;
    paid_at?: string;
    transaction_date?: string;
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

function nonEmptyString(value: unknown): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  const text = String(value).trim();
  return text.length > 0 ? text : undefined;
}

/**
 * ABA PayWay Check Transaction API service.
 *
 * This service verifies payment transactions by calling PayWay's Check Transaction API.
 * It is used after receiving a callback to confirm the transaction status, amount, and currency
 * before marking a payment as succeeded.
 *
 * API endpoint: POST /api/payment-gateway/v1/payments/check-transaction-2
 * Request format: multipart/form-data
 * Hash format: req_time + merchant_id + tran_id
 */
@Injectable()
export class PaywayVerificationService {
  private readonly logger = new Logger(PaywayVerificationService.name);

  constructor(
    private readonly configService: ConfigService,
    private readonly hashService: PaywayHashService,
  ) {}

  /**
   * Verify a transaction with PayWay's Check Transaction API.
   *
   * @param tranId - Transaction ID to verify
   * @returns Transaction details if successful
   * @throws BadRequestException if verification fails
   */
  async verifyTransaction(tranId: string): Promise<CheckTransactionResponse> {
    const baseUrl = this.configService.get<string>('ABA_PAYWAY_BASE_URL');
    const checkUrl = this.configService.get<string>('ABA_PAYWAY_CHECK_URL');
    const merchantId = this.configService.get<string>('ABA_PAYWAY_MERCHANT_ID');
    const apiKey = this.configService.get<string>('ABA_PAYWAY_API_KEY');

    if (!baseUrl || !checkUrl || !merchantId || !apiKey) {
      throw new BadRequestException(
        'PayWay verification configuration is incomplete.',
      );
    }

    const url = `${baseUrl}${checkUrl}`;
    const reqTime = this.hashService.formatRequestTime();
    const hash = this.hashService.generateCheckHash(
      reqTime,
      merchantId,
      tranId,
      apiKey,
    );

    const formData = new FormData();
    formData.append('req_time', reqTime);
    formData.append('merchant_id', merchantId);
    formData.append('tran_id', tranId);
    formData.append('hash', hash);

    try {
      const response = await fetch(url, {
        method: 'POST',
        body: formData,
        signal: AbortSignal.timeout(15000),
      });

      if (!response.ok) {
        throw new BadRequestException(
          `PayWay check transaction failed with status ${response.status}.`,
        );
      }

      const payload = (await response.json()) as CheckTransactionResponse;

      // PayWay wraps the transaction in `data` and reports the API result in
      // `status: { code, message }`. The payment outcome lives in
      // `data.payment_status` / `data.payment_status_code`; `status.code === '00'`
      // only means the API call itself succeeded. Normalize to a flat shape so
      // callers can read the payment outcome, amount, currency, and tran_id
      // consistently.
      const source = payload.data ?? payload;
      const statusTranId =
        typeof payload.status === 'object' && payload.status !== null
          ? nonEmptyString(payload.status.tran_id)
          : undefined;
      const normalized: CheckTransactionResponse = {
        ...source,
        status: source.status ?? payload.status,
        payment_status:
          nonEmptyString(source.payment_status) ??
          nonEmptyString(payload.payment_status),
        payment_status_code:
          source.payment_status_code ?? payload.payment_status_code,
        // PayWay may return numeric amounts; the payment service compares
        // strings, so coerce the fields it relies on. `total_amount` and
        // `payment_currency` are the names used by check-transaction-2.
        amount:
          nonEmptyString(source.amount) ??
          nonEmptyString(source.total_amount) ??
          nonEmptyString(payload.amount) ??
          nonEmptyString(payload.total_amount),
        currency:
          nonEmptyString(source.currency) ??
          nonEmptyString(source.payment_currency) ??
          nonEmptyString(payload.currency) ??
          nonEmptyString(payload.payment_currency),
        tran_id:
          nonEmptyString(source.tran_id) ??
          nonEmptyString(payload.tran_id) ??
          statusTranId,
        apv: nonEmptyString(source.apv) ?? nonEmptyString(payload.apv),
      };

      this.logger.log(
        `Transaction ${tranId} verified with payment status: ${
          normalized.payment_status ?? 'unknown'
        }`,
      );

      return normalized;
    } catch (error) {
      this.logger.error(
        `Failed to verify transaction ${tranId}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
      throw error;
    }
  }

  /**
   * Check if a verified transaction represents a successful payment.
   *
   * The payment outcome is `payment_status` (APPROVED, PENDING, DECLINED, ...).
   * `status` is the API envelope: `{ code: '00' }` only means the check call
   * succeeded, so it must never be read as proof of payment. A plain string
   * `status` is still accepted for older/flat response shapes.
   *
   * @param response - Check Transaction API response
   * @returns true if the transaction is successful
   */
  isTransactionSuccessful(response: CheckTransactionResponse): boolean {
    const paymentStatus = nonEmptyString(response.payment_status)?.toLowerCase();

    if (paymentStatus) {
      return (
        paymentStatus === 'approved' ||
        paymentStatus === 'success' ||
        paymentStatus === 'successful' ||
        paymentStatus === 'completed' ||
        paymentStatus === 'paid'
      );
    }

    if (typeof response.status === 'string') {
      const status = response.status.toLowerCase();
      return (
        status === 'success' ||
        status === 'completed' ||
        status === 'paid' ||
        status === 'approved' ||
        status === '00'
      );
    }

    return false;
  }

  /**
   * Check if a verified transaction is still awaiting payment. A pending
   * transaction must leave the payment PENDING — it is neither confirmed nor
   * failed.
   *
   * PayWay can also answer `{ status: { code: '6', message: 'tran_id not
   * found' } }` right after a checkout is created, before the transaction is
   * visible to the check API. That is not a failure either: the payment must
   * stay PENDING so a later callback or verification can confirm it.
   */
  isTransactionPending(response: CheckTransactionResponse): boolean {
    const paymentStatus = nonEmptyString(response.payment_status)?.toLowerCase();

    if (paymentStatus) {
      return (
        paymentStatus === 'pending' ||
        paymentStatus === 'processing' ||
        paymentStatus === 'initiated'
      );
    }

    if (response.payment_status_code === 2) {
      return true;
    }

    if (typeof response.status === 'object' && response.status !== null) {
      const code = nonEmptyString(response.status.code);
      const message = nonEmptyString(response.status.message)?.toLowerCase();
      if (code === '6' || (message && message.includes('not found'))) {
        return true;
      }
    }

    return false;
  }

  /**
   * Extract the bank reference from a verified transaction.
   *
   * @param response - Check Transaction API response
   * @returns Bank reference or null
   */
  extractBankReference(response: CheckTransactionResponse): string | null {
    return (
      nonEmptyString(response.apv) ??
      nonEmptyString(response.description) ??
      null
    );
  }
}
