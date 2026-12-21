import {
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { PaywayVerificationService } from './payway-verification.service.js';
import { PaywayHashService } from './payway-hash.service.js';
import { PaywayCallbackDto } from '../dto/payway-callback.dto.js';
import { PaymentsService } from '../payments.service.js';

/**
 * Processes an ABA PayWay callback.
 *
 * Extracted from `PaywayController` so the test-only callback simulator can
 * feed a signed payload through the exact same code path (hash verification,
 * transaction lookup, PayWay re-verification, and the confirm/fail/pending
 * state transition) without duplicating the logic.
 */
@Injectable()
export class PaywayCallbackService {
  constructor(
    private readonly verificationService: PaywayVerificationService,
    private readonly paymentsService: PaymentsService,
    private readonly hashService: PaywayHashService,
    private readonly configService: ConfigService,
  ) {}

  async handleCallback(dto: PaywayCallbackDto) {
    const tranId = dto.tran_id ?? dto.payway_id;

    if (!tranId) {
      return { received: false, reason: 'missing_transaction_id' };
    }

    // Verify the callback hash when PayWay supplies one. The hash is
    // HMAC SHA-512 over req_time + merchant_id + tran_id using the API key.
    if (dto.hash) {
      const merchantId = this.configService.get<string>(
        'ABA_PAYWAY_MERCHANT_ID',
      );
      const apiKey = this.configService.get<string>('ABA_PAYWAY_API_KEY');

      if (!dto.req_time || !merchantId || !apiKey) {
        throw new UnauthorizedException(
          'Callback signature cannot be verified.',
        );
      }

      const expectedHash = this.hashService.generateCheckHash(
        dto.req_time,
        merchantId,
        tranId,
        apiKey,
      );

      if (expectedHash !== dto.hash) {
        throw new UnauthorizedException('Invalid callback signature.');
      }
    }

    // Find payment by transaction reference
    const payment = await this.paymentsService.findByTransactionReference(
      tranId,
    );

    if (!payment) {
      return { received: false, reason: 'unknown_transaction_reference', tranId };
    }

    // Verify transaction with Check Transaction API
    try {
      const verification = await this.verificationService.verifyTransaction(
        tranId,
      );

      if (this.verificationService.isTransactionSuccessful(verification)) {
        const confirmed = await this.paymentsService.confirmProviderPayment(
          payment.id,
          'aba_payway',
          verification.tran_id ?? tranId,
          tranId,
          verification.amount ?? dto.amount ?? '0',
          verification.currency ?? dto.currency ?? 'USD',
        );

        return {
          received: true,
          outcome: 'confirmed',
          paymentNumber: confirmed.paymentNumber,
          receiptNumber: confirmed.receiptNumber,
          status: confirmed.status,
        };
      }

      // A pending transaction is not a failure: leave the payment PENDING so
      // a later callback or verification can still confirm it.
      if (this.verificationService.isTransactionPending(verification)) {
        return {
          received: true,
          outcome: 'pending',
          paymentNumber: payment.paymentNumber,
          status: payment.status,
        };
      }

      // Transaction failed or cancelled
      const failed = await this.paymentsService.failProviderPayment(
        payment.id,
        'aba_payway',
        verification.tran_id ?? tranId,
        tranId,
        verification.amount ?? dto.amount ?? '0',
        verification.currency ?? dto.currency ?? 'USD',
      );

      return {
        received: true,
        outcome: 'failed',
        paymentNumber: failed.paymentNumber,
        status: failed.status,
      };
    } catch (error) {
      // If verification fails, we don't mark the payment as failed
      // The webhook may be retried later
      return {
        received: true,
        outcome: 'verification_failed',
        reason: error instanceof Error ? error.message : 'unknown error',
      };
    }
  }
}
