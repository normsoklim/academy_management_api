import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { Injectable, Logger } from '@nestjs/common';

import { BakongService } from '../bakong/bakong.service.js';
import { PaymentsService } from '../payments.service.js';
import { PaymentStatus } from '../enums/payment-status.enum.js';
import { PaymentProvider } from '../enums/payment-provider.enum.js';

/**
 * BullMQ worker that automatically verifies Bakong payments by polling
 * Bakong's `check_transaction_by_md5` API every 3 seconds.
 *
 * The job continues until the transaction is found, the payment expires,
 * or the maximum number of attempts is reached. Network errors and temporary
 * Bakong errors are retried; not-found results are retried until expiry.
 */
@Processor('payment-verification')
@Injectable()
export class PaymentVerificationProcessor extends WorkerHost {
  private readonly logger = new Logger(PaymentVerificationProcessor.name);

  constructor(
    private readonly bakongService: BakongService,
    private readonly paymentsService: PaymentsService,
  ) {
    super();
  }

  async process(job: Job): Promise<void> {
    const { paymentId } = job.data as { paymentId: string };

    const payment = await this.paymentsService.findById(paymentId);

    if (!payment) {
      this.logger.warn(
        `Payment ${paymentId} not found; skipping verification.`,
      );
      return;
    }

    // Idempotent: skip if already in a terminal state.
    if (
      payment.status !== PaymentStatus.PENDING &&
      payment.status !== PaymentStatus.PROCESSING
    ) {
      this.logger.log(
        `Payment ${payment.paymentNumber} is already ${payment.status}; skipping verification.`,
      );
      return;
    }

    // If the QR has expired, perform a final verification before marking
    // expired to avoid missing a payment made just before expiration.
    if (payment.expiresAt && new Date() >= payment.expiresAt) {
      const finalResult = await this.bakongService.checkTransaction(
        payment.bakongMd5 ?? '',
      );

      if (finalResult.success && finalResult.transaction) {
        await this.confirmPayment(payment, finalResult.transaction);
        return;
      }

      await this.paymentsService.markExpired(payment.id);
      return;
    }

    const result = await this.bakongService.checkTransaction(
      payment.bakongMd5 ?? '',
    );

    // Transaction not found yet - retry until expiry.
    if (result.notFound) {
      throw new Error('PAYMENT_NOT_FOUND_YET');
    }

    // Actual transaction failure.
    if (result.failed) {
      await this.paymentsService.markFailed(payment.id);
      return;
    }

    // Unconfirmed / unexpected response - retry.
    if (!result.success || !result.transaction) {
      throw new Error('BAKONG_VERIFICATION_UNCONFIRMED');
    }

    const transaction = result.transaction;

    // Validate transaction details before marking as PAID.
    if (
      Number(transaction.amount) !== Number(payment.amount) ||
      transaction.currency !== payment.currency ||
      transaction.toAccountId !== payment.receiverAccountId
    ) {
      this.logger.error(
        `Payment verification mismatch for ${payment.id}: ` +
          `expected ${payment.amount} ${payment.currency} to ${payment.receiverAccountId}, ` +
          `got ${transaction.amount} ${transaction.currency} to ${transaction.toAccountId}`,
      );
      await this.paymentsService.flagForReview(payment.id);
      return;
    }

    // Confirm atomically with a unique transaction hash.
    await this.confirmPayment(payment, transaction);
  }

  private async confirmPayment(
    payment: { id: string; paymentNumber: string },
    transaction: {
      hash: string;
      fromAccountId?: string;
      toAccountId: string;
      currency: string;
      amount: number;
    },
  ): Promise<void> {
    try {
      await this.paymentsService.confirmBakongPayment({
        paymentId: payment.id,
        transactionHash: transaction.hash,
        senderAccountId: transaction.fromAccountId ?? null,
        amount: String(transaction.amount),
        currency: transaction.currency,
        receiverAccountId: transaction.toAccountId,
      });

      this.logger.log(
        `Payment ${payment.paymentNumber} confirmed via Bakong (tx ${transaction.hash}).`,
      );
    } catch (error) {
      // If the transaction hash is already used by another payment, this is
      // a duplicate job or a replay. Treat as idempotent no-op.
      this.logger.error(
        `Failed to confirm payment ${payment.paymentNumber}: ${
          error instanceof Error ? error.message : 'unknown error'
        }`,
      );
      throw error;
    }
  }
}
