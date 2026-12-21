import { Injectable } from '@nestjs/common';
import { createHmac } from 'node:crypto';

/**
 * Fields that participate in the ABA PayWay Purchase API hash.
 *
 * PayWay concatenates the values in this exact order (missing fields are
 * treated as empty strings) and signs the result with HMAC SHA-512 using the
 * merchant API key. The digest is sent as a Base64 string.
 */
export interface PaywayPurchaseHashFields {
  req_time: string;
  merchant_id: string;
  tran_id: string;
  amount: string;
  items?: string;
  shipping?: string;
  firstname?: string;
  lastname?: string;
  email?: string;
  phone?: string;
  type?: string;
  payment_option?: string;
  return_url?: string;
  cancel_url?: string;
  continue_success_url?: string;
  return_deeplink?: string;
  currency?: string;
  custom_fields?: string;
  return_params?: string;
  payout?: string;
  lifetime?: string;
  additional_params?: string;
  google_pay_token?: string;
  skip_success_page?: string;
}

const PURCHASE_HASH_ORDER: (keyof PaywayPurchaseHashFields)[] = [
  'req_time',
  'merchant_id',
  'tran_id',
  'amount',
  'items',
  'shipping',
  'firstname',
  'lastname',
  'email',
  'phone',
  'type',
  'payment_option',
  'return_url',
  'cancel_url',
  'continue_success_url',
  'return_deeplink',
  'currency',
  'custom_fields',
  'return_params',
  'payout',
  'lifetime',
  'additional_params',
  'google_pay_token',
  'skip_success_page',
];

/**
 * HMAC SHA-512 signing service for ABA PayWay.
 *
 * ABA PayWay uses HMAC SHA-512 (Base64-encoded) for both:
 * - Purchase API requests
 * - Check Transaction API requests
 *
 * The hash is computed over concatenated field values in a specific order,
 * then signed with the merchant API key.
 */
@Injectable()
export class PaywayHashService {
  /**
   * Format the current time as PayWay's `req_time` value.
   *
   * PayWay expects `YYYYMMDDHHmmss` in UTC (e.g. `20261218102450`). Epoch
   * seconds are rejected with "Wrong Hash".
   */
  formatRequestTime(date: Date = new Date()): string {
    const pad = (value: number) => String(value).padStart(2, '0');
    return (
      `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
      `${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}`
    );
  }

  /**
   * Generate HMAC SHA-512 hash for PayWay Purchase API.
   *
   * Hash format (in order):
   * req_time + merchant_id + tran_id + amount + items + shipping + firstname +
   * lastname + email + phone + type + payment_option + return_url + cancel_url +
   * continue_success_url + return_deeplink + currency + custom_fields +
   * return_params + payout + lifetime + additional_params + google_pay_token +
   * skip_success_page
   *
   * @param fields - Purchase fields to sign
   * @param apiKey - ABA API key
   * @returns Base64-encoded HMAC SHA-512 hash
   */
  generatePurchaseHash(
    fields: PaywayPurchaseHashFields,
    apiKey: string,
  ): string {
    const data = PURCHASE_HASH_ORDER.map((key) => fields[key] ?? '').join('');
    return this.sign(data, apiKey);
  }

  /**
   * Generate HMAC SHA-512 hash for PayWay Check Transaction API.
   *
   * Hash format: req_time + merchant_id + tran_id
   *
   * @param reqTime - UTC request timestamp
   * @param merchantId - ABA merchant ID
   * @param tranId - Transaction ID to check
   * @param apiKey - ABA API key
   * @returns Base64-encoded HMAC SHA-512 hash
   */
  generateCheckHash(
    reqTime: string,
    merchantId: string,
    tranId: string,
    apiKey: string,
  ): string {
    const data = `${reqTime}${merchantId}${tranId}`;
    return this.sign(data, apiKey);
  }

  /**
   * Sign data with HMAC SHA-512 using the API key.
   *
   * PayWay expects the digest as a Base64 string (hex digests are rejected
   * with "Wrong Hash").
   *
   * @param data - Data to sign
   * @param apiKey - ABA API key
   * @returns Base64-encoded HMAC SHA-512 hash
   */
  private sign(data: string, apiKey: string): string {
    const hmac = createHmac('sha512', apiKey);
    hmac.update(data);
    return hmac.digest('base64');
  }
}
