import {
  Injectable,
  Logger,
} from '@nestjs/common';
import { Interval } from '@nestjs/schedule';
import { DataSource } from 'typeorm';

import { NotificationQueueService } from '../queue/notification-queue.service.js';

@Injectable()
export class NotificationScheduleDispatcherService {
  private readonly logger = new Logger(
    NotificationScheduleDispatcherService.name,
  );

  constructor(
    private readonly dataSource: DataSource,
    private readonly queueService: NotificationQueueService,
  ) {}

  @Interval(10000)
  async dispatchDueSchedules() {
    try {
      const scheduleIds = await this.dataSource.transaction(
        async (manager) => {
          const rows = await manager.query(
            `
            SELECT id
            FROM notification_schedules
            WHERE status = 'PENDING'
              AND scheduled_at <= NOW()
            ORDER BY scheduled_at ASC
            LIMIT 100
            FOR UPDATE SKIP LOCKED
            `,
          );

          if (rows.length === 0) {
            return [];
          }

          const ids = rows.map((row: { id: string }) => row.id);

          await manager.query(
            `
            UPDATE notification_schedules
            SET status = 'PROCESSING',
                updated_at = NOW()
            WHERE id = ANY($1::uuid[])
            `,
            [ids],
          );

          return ids;
        },
      );

      for (const id of scheduleIds) {
        await this.queueService.addScheduledNotificationJob(id);
      }
    } catch (error) {
      this.logger.error(
        'Failed to dispatch scheduled notifications.',
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
