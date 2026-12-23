import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { EntityManager } from 'typeorm';

import { NotificationService } from '../../../notifications/services/notification.service.js';
import {
  NotificationCategory,
  NotificationChannel,
} from '../../../notifications/common/enums/notification.enums.js';
import { LmsNotificationType } from '../enums/lms-notification-type.enum.js';

@Injectable()
export class LmsNotificationService {
  constructor(
    private readonly notificationService: NotificationService,
  ) {}

  /**
   * Publishes an LMS notification event through the core notification service
   * so it is persisted and delivered asynchronously through the shared
   * notification pipeline (transactional outbox + BullMQ).
   */
  async publish(
    input: {
      recipientId: string;
      type: LmsNotificationType;
      title: string;
      message: string;
      channel?: NotificationChannel;
      entityType?: string | null;
      entityId?: string | null;
      metadata?: Record<string, unknown> | null;
    },
    manager?: EntityManager,
  ) {
    return this.notificationService.sendNotification(
      {
        userId: input.recipientId,
        category: NotificationCategory.LMS,
        eventKey: String(input.type),
        title: input.title,
        message: input.message,
        data: input.metadata ?? null,
        actionUrl: null,
        channels: [input.channel ?? NotificationChannel.IN_APP],
        mandatory: false,
      },
      manager,
    );
  }
}
