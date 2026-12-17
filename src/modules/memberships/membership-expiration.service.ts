import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';

import { getAcademyTimezone } from '../batches/utils/academy-date.util.js';
import { MembershipsService } from './memberships.service.js';

/**
 * Runs the idempotent membership expiration rule once a day. The service
 * method itself uses a transaction and row locks, so overlapping runs or a
 * manual trigger cannot expire the same membership twice.
 */
@Injectable()
export class MembershipExpirationService {
  private readonly logger = new Logger(
    MembershipExpirationService.name,
  );

  constructor(
    private readonly membershipsService: MembershipsService,
  ) {}

  @Cron('0 2 * * *', { timeZone: getAcademyTimezone() })
  async expireMemberships(): Promise<void> {
    try {
      const { expired } = await this.membershipsService.expireDueMemberships();

      if (expired > 0) {
        this.logger.log(`Expired ${expired} membership(s).`);
      }
    } catch (error) {
      this.logger.error(
        'Failed to expire memberships.',
        error instanceof Error ? error.stack : undefined,
      );
    }
  }
}
