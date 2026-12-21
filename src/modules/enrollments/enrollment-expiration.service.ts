import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';

import { getAcademyTimezone } from '../batches/utils/academy-date.util.js';
import { EnrollmentsService } from './enrollments.service.js';

/**
 * Cancels unpaid enrollments whose payment window has passed and releases
 * their reserved promotion usage. The service method locks each enrollment
 * inside its own transaction, so overlapping runs or manual triggers cannot
 * expire the same enrollment twice.
 */
@Injectable()
export class EnrollmentExpirationService {
  private readonly logger = new Logger(EnrollmentExpirationService.name);

  constructor(private readonly enrollmentsService: EnrollmentsService) {}

  @Cron('0 * * * *', { timeZone: getAcademyTimezone() })
  async expireUnpaidEnrollments(): Promise<void> {
    try {
      const { expired } =
        await this.enrollmentsService.expireUnpaidEnrollments();

      if (expired > 0) {
        this.logger.log(`Expired ${expired} unpaid enrollment(s).`);
      }
    } catch (error) {
      this.logger.error(
        'Failed to expire unpaid enrollments.',
        error instanceof Error ? error.stack : undefined,
      );
    }
  }
}
