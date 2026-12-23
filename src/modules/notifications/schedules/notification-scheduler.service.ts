import {
  Injectable,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import {
  NotificationCategory,
  NotificationChannel,
} from '../common/enums/notification.enums.js';
import { NotificationSchedule } from './entities/notification-schedule.entity.js';
import { NotificationScheduleStatus } from './entities/notification-schedule.entity.js';

export interface CreateScheduledNotificationInput {
  userId: string;
  templateKey: string;
  category: NotificationCategory;
  eventKey: string;
  channel: NotificationChannel;
  templateData?: Record<string, unknown>;
  scheduledAt: Date;
  idempotencyKey: string;
}

@Injectable()
export class NotificationSchedulerService {
  constructor(
    @InjectRepository(NotificationSchedule)
    private readonly scheduleRepository: Repository<NotificationSchedule>,
  ) {}

  async scheduleNotification(
    input: CreateScheduledNotificationInput,
  ) {
    if (input.scheduledAt <= new Date()) {
      throw new BadRequestException(
        'Scheduled time must be in the future.',
      );
    }

    const schedule = this.scheduleRepository.create({
      ...input,
      templateData: input.templateData ?? {},
      status: NotificationScheduleStatus.PENDING,
    });

    return this.scheduleRepository.save(schedule);
  }

  async cancelSchedule(
    scheduleId: string,
    userId: string,
    isAdmin = false,
  ) {
    const query = this.scheduleRepository
      .createQueryBuilder()
      .update(NotificationSchedule)
      .set({
        status: NotificationScheduleStatus.CANCELLED,
        cancelledAt: new Date(),
      })
      .where('id = :scheduleId', { scheduleId })
      .andWhere('status = :status', { status: 'PENDING' });

    if (!isAdmin) {
      query.andWhere('user_id = :userId', { userId });
    }

    const result = await query.execute();

    if (!result.affected) {
      throw new BadRequestException(
        'Schedule cannot be cancelled because it does not exist, is not owned by you, or is already processing.',
      );
    }

    return {
      scheduleId,
      status: 'CANCELLED',
    };
  }
}
