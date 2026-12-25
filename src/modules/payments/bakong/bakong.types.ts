/**
 * TypeScript types for Bakong Open API - Check Transaction by MD5.
 *
 * Endpoint: POST /v1/check_transaction_by_md5
 * Sandbox: https://sit-api-bakong.nbc.gov.kh
 * Production: https://api-bakong.nbc.gov.kh
 *
 * Official documentation: https://sit-api-bakong.nbc.gov.kh/document
 */

/** Request body for checking a transaction by MD5. */
export interface BakongCheckTransactionRequest {
  /** MD5 hash of the KHQR string generated for the payment. */
  md5: string;
}

/** Transaction data returned by Bakong when a transaction is found. */
export interface BakongTransactionData {
  /** Unique transaction hash. */
  hash: string;
  /** Sender account identifier (e.g. customer@bank). */
  fromAccountId: string;
  /** Receiver account identifier (merchant account). */
  toAccountId: string;
  /** Currency code: USD or KHR. */
  currency: string;
  /** Amount received. */
  amount: number;
}

/** Raw response from Bakong's check_transaction_by_md5 API. */
export interface BakongCheckTransactionResponse {
  /** API result code. 0 means success. */
  responseCode: number;
  /** Human-readable result message. */
  responseMessage: string;
  /** Bakong-specific error code (1 = not found, 3 = failed, etc.). */
  errorCode?: number;
  /** Transaction data when responseCode is 0 and the transaction exists. */
  data: BakongTransactionData | null;
}

/** Normalized result of checking a Bakong transaction. */
export interface BakongVerificationResult {
  /** Whether Bakong confirmed a successful transaction. */
  success: boolean;
  /** Whether the transaction was not found (still pending). */
  notFound: boolean;
  /** Whether the transaction failed. */
  failed: boolean;
  /** Raw Bakong response. */
  raw: BakongCheckTransactionResponse;
  /** Transaction data, if available. */
  transaction?: BakongTransactionData;
}

/** Error codes returned by Bakong in the errorCode field. */
export enum BakongErrorCode {
  /** Transaction not found yet - continue polling. */
  NOT_FOUND = 1,
  /** Transaction failed. */
  FAILED = 3,
}
