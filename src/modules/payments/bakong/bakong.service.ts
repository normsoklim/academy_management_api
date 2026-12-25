import {
  Injectable,
  UnauthorizedException,
  ServiceUnavailableException,
  Logger,
} from '@nestjs/common';
import { HttpService } from '@nestjs/axios';
import { ConfigService } from '@nestjs/config';
import { firstValueFrom } from 'rxjs';

import {
  BakongCheckTransactionRequest,
  BakongCheckTransactionResponse,
  BakongVerificationResult,
  BakongErrorCode,
} from './bakong.types.js';

/**
 * Bakong KHQR integration service.
 *
 * Calls Bakong's `check_transaction_by_md5` API to verify payment status.
 * All communication with Bakong happens server-side only; the Bakong access
 * token is never exposed to the frontend.
 */
@Injectable()
export class BakongService {
  private readonly logger = new Logger(BakongService.name);
  private readonly checkTransactionUrl: string;
  private readonly token: string;

  constructor(
    private readonly http: HttpService,
    private readonly config: ConfigService,
  ) {
    this.checkTransactionUrl = this.config.getOrThrow('BAKONG_CHECK_TRANSACTION_URL');
    this.token = this.config.getOrThrow('BAKONG_ACCESS_TOKEN');
  }

  /**
   * Checks a Bakong transaction status by MD5.
   *
   * The MD5 must be generated from the exact KHQR string generated for that
   * payment. Returns a normalized result that the verification worker can
   * act on without needing to know Bakong's response shape.
   */
  async checkTransaction(md5: string): Promise<BakongVerificationResult> {
    const request: BakongCheckTransactionRequest = { md5 };

    let response: BakongCheckTransactionResponse;

    try {
      const httpResponse = await firstValueFrom(
        this.http.post<BakongCheckTransactionResponse>(
          this.checkTransactionUrl,
          request,
          {
            headers: {
              Authorization: `Bearer ${this.token}`,
              'Content-Type': 'application/json',
            },
            timeout: 10000,
          },
        ),
      );

      response = httpResponse.data;
    } catch (error: unknown) {
      const axiosError = error as { response?: { status?: number } };

      if (axiosError.response?.status === 401) {
        this.logger.error('Bakong authentication failed: invalid access token.');
        throw new UnauthorizedException('Bakong authentication failed.');
      }

      const message =
        error instanceof Error ? error.message : 'unknown error';
      this.logger.warn(
        `Bakong API unavailable for MD5 ${md5}: ${message}`,
      );
      throw new ServiceUnavailableException(
        'Unable to verify payment with Bakong.',
      );
    }

    return this.normalizeResponse(response);
  }

  /**
   * Normalizes Bakong's raw response into a common verification result.
   *
   * Validation rules (per the integration guide):
   * - responseCode === 0 and data exists => success
   * - errorCode === 1 and data is null => not found yet (keep polling)
   * - errorCode === 3 and data is null => transaction failed
   * - Anything else => unconfirmed
   */
  private normalizeResponse(
    response: BakongCheckTransactionResponse,
  ): BakongVerificationResult {
    const { responseCode, data, errorCode } = response;

    // Successful transaction.
    if (responseCode === 0 && data) {
      return {
        success: true,
        notFound: false,
        failed: false,
        raw: response,
        transaction: data,
      };
    }

    // Transaction not found yet - keep polling.
    if (errorCode === BakongErrorCode.NOT_FOUND && !data) {
      return {
        success: false,
        notFound: true,
        failed: false,
        raw: response,
      };
    }

    // Transaction failed.
    if (errorCode === BakongErrorCode.FAILED && !data) {
      return {
        success: false,
        notFound: false,
        failed: true,
        raw: response,
      };
    }

    // Unconfirmed / unexpected response.
    return {
      success: false,
      notFound: false,
      failed: false,
      raw: response,
    };
  }
}
