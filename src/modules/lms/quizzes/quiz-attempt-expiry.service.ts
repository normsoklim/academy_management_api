import { Injectable, Logger } from '@nestjs/common';
import { Interval } from '@nestjs/schedule';

import { QuizzesService } from './quizzes.service.js';

const EXPIRY_INTERVAL_MS = 60_000;

/**
 * Periodically closes overdue in-progress quiz attempts. The job is safe to
 * run in multiple instances because each attempt is expired inside its own
 * transaction with a row lock and an idempotent status check. Expiry preserves
 * the attempt's `expires_at` value and its EXPIRED status after grading.
 */
@Injectable()
export class QuizAttemptExpiryService {
  private readonly logger = new Logger(QuizAttemptExpiryService.name);
  private running = false;

  constructor(private readonly quizzesService: QuizzesService) {}

  @Interval('quiz-attempt-expiry', EXPIRY_INTERVAL_MS)
  async handleInterval(): Promise<void> {
    await this.expireOverdueAttempts();
  }

  async expireOverdueAttempts(now = new Date()): Promise<number> {
    if (this.running) {
      return 0;
    }

    this.running = true;
    const startedAt = Date.now();

    try {
      const processed = await this.quizzesService.expireOverdueAttempts(now);

      if (processed > 0) {
        this.logger.log(
          `Expired ${processed} overdue quiz attempt(s) in ${
            Date.now() - startedAt
          }ms`,
        );
      }

      return processed;
    } catch (error) {
      this.logger.error(
        `Quiz attempt expiry job failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return 0;
    } finally {
      this.running = false;
    }
  }
}
