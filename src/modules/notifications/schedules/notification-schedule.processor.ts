import {
  Injectable,
  Logger,
} from '@nestjs/common';
import {
  Processor,
  WorkerHost,
} from '@nestjs/bullmq';
import { Job } from 'bullmq';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import {
  NOTIFICATION_QUEUES,
  NOTIFICATION_JOB_NAMES,
} from '../queue/constants/notification-queue.constants.js';
import { NotificationSchedule } from './entities/notification-schedule.entity.js';
import { NotificationScheduleStatus } from './entities/notification-schedule.entity.js';
import { NotificationService } from '../services/notification.service.js';

@Injectable()
@Processor(NOTIFICATION_QUEUES.DELIVERY, {
  concurrency: 5,
})
export class NotificationScheduleProcessor extends WorkerHost {
  private readonly logger = new Logger(NotificationScheduleProcessor.name);

  constructor(
    @InjectRepository(NotificationSchedule)
    private readonly scheduleRepository: Repository<NotificationSchedule>,

    private readonly notificationService: NotificationService,
  ) {
    super();
  }

  async process(job: Job): Promise<void> {
    if (
      job.name !== NOTIFICATION_JOB_NAMES.PROCESS_SCHEDULED_NOTIFICATION
    ) {
      return;
    }

    const scheduleId = job.data.scheduleId as string;

    const schedule = await this.scheduleRepository.findOne({
      where: { id: scheduleId },
    });

    if (
      !schedule ||
      schedule.status === 'COMPLETED' ||
      schedule.status === 'CANCELLED'
    ) {
      return;
    }

    try {
      const result = await this.notificationService.sendNotification({
        userId: schedule.userId,
        category: schedule.category,
        eventKey: schedule.eventKey,
        templateKey: schedule.templateKey,
        templateVariables: (schedule.templateData ?? {}) as Record<
          string,
          string
        >,
        title: schedule.eventKey,
        message: schedule.eventKey,
        channels: [schedule.channel],
        idempotencyKey: `schedule:${schedule.id}`,
      });

      schedule.notificationId = result.notification.id;
      schedule.status = NotificationScheduleStatus.COMPLETED;
      schedule.processedAt = new Date();
      schedule.lastError = null;

      await this.scheduleRepository.save(schedule);

      this.logger.log(
        `Scheduled notification ${scheduleId} completed as notification ${result.notification.id}.`,
      );
    } catch (error) {
      schedule.attempts += 1;
      schedule.status = NotificationScheduleStatus.FAILED;
      schedule.lastError =
        error instanceof Error ? error.message : 'Unknown error';

      await this.scheduleRepository.save(schedule);

      this.logger.error(
        `Scheduled notification ${scheduleId} failed: ${schedule.lastError}`,
      );

      throw error;
    }
  }
}
