import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import { Notification } from '../entities/notification.entity.js';
import { NotificationOutbox } from '../entities/notification-outbox.entity.js';
import { NotificationPreference } from '../entities/notification-preference.entity.js';
import {
  NotificationChannel,
  NotificationStatus,
  NotificationType,
  NotificationPriority,
  NotificationOutboxStatus,
} from '../enums/notification-enums.js';

export interface CreateNotificationInput {
  recipientId: string;
  type: NotificationType;
  title: string;
  message: string;
  channel?: NotificationChannel;
  priority?: string;
  entityType?: string;
  entityId?: string;
  metadata?: Record<string, unknown>;
}

@Injectable()
export class NotificationService {
  constructor(
    @InjectRepository(Notification)
    private readonly notificationRepository: Repository<Notification>,

    @InjectRepository(NotificationOutbox)
    private readonly outboxRepository: Repository<NotificationOutbox>,

    @InjectRepository(NotificationPreference)
    private readonly preferenceRepository: Repository<NotificationPreference>,

  ) {}

  async create(input: CreateNotificationInput, manager?: EntityManager) {
    const repository = manager
      ? manager.getRepository(Notification)
      : this.notificationRepository;

    const notification = repository.create({
      recipientId: input.recipientId,
      type: input.type,
      title: input.title,
      message: input.message,
      channel: input.channel ?? NotificationChannel.IN_APP,
      priority: (input.priority as NotificationPriority) ?? NotificationPriority.NORMAL,
      entityType: input.entityType ?? null,
      entityId: input.entityId ?? null,
      metadata: input.metadata ?? null,
      status: NotificationStatus.PENDING,
    });

    const saved = await repository.save(notification);

    return {
      message: 'Notification created successfully.',
      data: saved,
    };
  }

  async findAll(recipientId: string, page = 1, limit = 20) {
    const [data, total] = await this.notificationRepository.findAndCount({
      where: { recipientId },
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    return {
      data,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getUnreadCount(recipientId: string) {
    const count = await this.notificationRepository.count({
      where: {
        recipientId,
        status: NotificationStatus.PENDING,
      },
    });

    return {
      data: { unreadCount: count },
    };
  }

  async markAsRead(notificationId: string, recipientId: string) {
    const notification = await this.notificationRepository.findOne({
      where: { id: notificationId, recipientId },
    });

    if (!notification) {
      throw new NotFoundException('Notification not found.');
    }

    notification.status = NotificationStatus.READ;
    notification.readAt = new Date();

    const saved = await this.notificationRepository.save(notification);

    return {
      message: 'Notification marked as read.',
      data: saved,
    };
  }

  async markAllAsRead(recipientId: string) {
    await this.notificationRepository.update(
      {
        recipientId,
        status: NotificationStatus.PENDING,
      },
      {
        status: NotificationStatus.READ,
        readAt: new Date(),
      },
    );

    return {
      message: 'All notifications marked as read.',
    };
  }

  async publishToOutbox(
    input: Omit<CreateNotificationInput, 'channel'> & {
      channel: NotificationChannel;
    },
    manager?: EntityManager,
  ) {
    const repository = manager
      ? manager.getRepository(NotificationOutbox)
      : this.outboxRepository;

    const outbox = repository.create({
      recipientId: input.recipientId,
      type: input.type,
      title: input.title,
      message: input.message,
      channel: input.channel,
      status: NotificationOutboxStatus.PENDING,
      entityType: input.entityType ?? null,
      entityId: input.entityId ?? null,
      metadata: input.metadata ?? null,
      attempts: 0,
      maxAttempts: 3,
    });

    const saved = await repository.save(outbox);

    return {
      message: 'Notification queued for delivery.',
      data: saved,
    };
  }

  async getPendingOutbox(limit = 100) {
    return this.outboxRepository.find({
      where: { status: NotificationOutboxStatus.PENDING },
      order: { createdAt: 'ASC' },
      take: limit,
    });
  }

  async markOutboxProcessed(
    outboxId: string,
    status: NotificationOutboxStatus,
    errorMessage?: string,
    manager?: EntityManager,
  ) {
    const repository = manager
      ? manager.getRepository(NotificationOutbox)
      : this.outboxRepository;

    const outbox = await repository.findOne({ where: { id: outboxId } });

    if (!outbox) {
      throw new NotFoundException('Outbox record not found.');
    }

    outbox.status = status;
    outbox.processedAt = new Date();
    outbox.attempts = outbox.attempts + 1;
    outbox.errorMessage = errorMessage ?? null;

    return repository.save(outbox);
  }

  async getPreferences(userId: string) {
    return this.preferenceRepository.find({
      where: { userId },
    });
  }

  async updatePreference(
    userId: string,
    channel: string,
    enabled: boolean,
  ) {
    let preference = await this.preferenceRepository.findOne({
      where: { userId, channel },
    });

    if (!preference) {
      preference = this.preferenceRepository.create({
        userId,
        channel,
        enabled,
      });
    } else {
      preference.enabled = enabled;
    }

    const saved = await this.preferenceRepository.save(preference);

    return {
      message: 'Notification preference updated successfully.',
      data: saved,
    };
  }
}
