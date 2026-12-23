import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, IsNull, Repository } from 'typeorm';

import { User } from '../../users/entities/user.entity.js';
import { Notification } from '../entities/notification.entity.js';
import { NotificationDelivery } from '../entities/notification-delivery.entity.js';
import { NotificationDeliveryAttempt } from '../entities/notification-delivery-attempt.entity.js';
import { NotificationTemplate } from '../entities/notification-template.entity.js';
import { NotificationPreference } from '../entities/notification-preference.entity.js';
import { NotificationOutbox } from '../entities/notification-outbox.entity.js';
import {
  NotificationCategory,
  NotificationChannel,
  NotificationDeliveryStatus,
  NotificationOutboxStatus,
  NotificationPriority,
} from '../common/enums/notification.enums.js';
import { OutboxService } from '../outbox/outbox.service.js';
import { NotificationPreferencesService } from '../preferences/notification-preferences.service.js';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  isMandatoryNotification,
} from '../preferences/notification-preferences.policy.js';
import { QueryNotificationsDto } from '../notifications/dto/query-notifications.dto.js';
import { UpdateNotificationPreferencesDto } from '../preferences/dto/update-notification-preferences.dto.js';

export interface SendNotificationInput {
  userId: string;
  category: NotificationCategory;
  eventKey: string;
  title: string;
  message: string;
  data?: Record<string, unknown> | null;
  actionUrl?: string | null;
  priority?: NotificationPriority;
  channels: NotificationChannel[];
  mandatory?: boolean;
  templateKey?: string | null;
  templateVariables?: Record<string, string> | null;
  idempotencyKey?: string;
  recipientEmail?: string | null;
}

export interface SendNotificationResult {
  notification: Notification;
  deliveries: NotificationDelivery[];
}

export interface CreateNotificationInput {
  userId: string;
  category: NotificationCategory;
  eventKey: string;
  title: string;
  message: string;
  data?: Record<string, unknown>;
  actionUrl?: string;
  priority?: NotificationPriority;
  channels: NotificationChannel[];
  idempotencyKey: string;
}

export interface CreateNotificationResult {
  notificationId: string;
  deliveryIds: string[];
  outboxId: string;
  alreadyExists: boolean;
}

export interface LegacyNotificationInput {
  recipientId: string;
  type: NotificationCategory;
  title: string;
  message: string;
  channel?: NotificationChannel;
  priority?: NotificationPriority | string;
  entityType?: string | null;
  entityId?: string | null;
  metadata?: Record<string, unknown> | null;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function renderTemplate(
  template: string | null,
  variables: Record<string, string> | null,
  forHtml: boolean,
): string | null {
  if (!template) {
    return null;
  }

  let result = template;

  for (const [key, value] of Object.entries(variables ?? {})) {
    const replacement = forHtml ? escapeHtml(value) : value;
    result = result.replace(new RegExp(`{{\\s*${key}\\s*}}`, 'g'), replacement);
  }

  return result;
}

@Injectable()
export class NotificationService {
  constructor(
    private readonly dataSource: DataSource,

    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    @InjectRepository(Notification)
    private readonly notificationRepository: Repository<Notification>,

    @InjectRepository(NotificationDelivery)
    private readonly deliveryRepository: Repository<NotificationDelivery>,

    @InjectRepository(NotificationDeliveryAttempt)
    private readonly attemptRepository: Repository<NotificationDeliveryAttempt>,

    @InjectRepository(NotificationTemplate)
    private readonly templateRepository: Repository<NotificationTemplate>,

    @InjectRepository(NotificationPreference)
    private readonly preferenceRepository: Repository<NotificationPreference>,

    @InjectRepository(NotificationOutbox)
    private readonly outboxRepository: Repository<NotificationOutbox>,

    private readonly outboxService: OutboxService,

    private readonly preferenceService: NotificationPreferencesService,
  ) {}

  private isChannelEnabled(
    manager: EntityManager,
    userId: string,
    category: NotificationCategory,
    channel: NotificationChannel,
    eventKey: string,
  ): Promise<boolean> {
    // Security-critical authentication messages and other mandatory
    // security events are always delivered, regardless of preferences.
    if (
      category === NotificationCategory.AUTHENTICATION ||
      isMandatoryNotification(eventKey)
    ) {
      return Promise.resolve(true);
    }

    const preferenceRepository = manager.getRepository(
      NotificationPreference,
    );

    return (async () => {
      const preference = await preferenceRepository.findOne({
        where: { userId, category, channel },
      });

      // Default to enabled when no preference has been saved yet.
      return preference ? preference.isEnabled : true;
    })();
  }

  async sendNotification(
    input: SendNotificationInput,
    manager?: EntityManager,
  ): Promise<SendNotificationResult> {
    const user = await this.userRepository.findOne({
      where: { id: input.userId },
    });

    if (!user || user.deletedAt) {
      throw new NotFoundException('Recipient user not found.');
    }

    let title = input.title;
    let message = input.message;
    let html: string | null = null;

    if (input.templateKey) {
      const templateRepository = manager
        ? manager.getRepository(NotificationTemplate)
        : this.templateRepository;

      const template = await templateRepository.findOne({
        where: {
          templateKey: input.templateKey,
          isActive: true,
        },
      });

      if (!template) {
        throw new BadRequestException('Notification template not found.');
      }

      const channel = input.channels.includes(NotificationChannel.EMAIL)
        ? NotificationChannel.EMAIL
        : input.channels[0] ?? NotificationChannel.IN_APP;

      if (template.channel !== channel) {
        throw new BadRequestException(
          'Template channel does not match the requested channel.',
        );
      }

      title =
        renderTemplate(template.titleTemplate, input.templateVariables ?? null, false)
        ?? input.title;
      message =
        renderTemplate(template.bodyTemplate, input.templateVariables ?? null, false)
        ?? input.message;

      if (channel === NotificationChannel.EMAIL) {
        html =
          renderTemplate(template.htmlTemplate, input.templateVariables ?? null, true)
          ?? null;
      }
    }

    const execute = async (m: EntityManager): Promise<SendNotificationResult> => {
      const notificationRepository = m.getRepository(Notification);
      const deliveryRepository = m.getRepository(NotificationDelivery);
      const outboxRepository = m.getRepository(NotificationOutbox);

      const notification = notificationRepository.create({
        userId: input.userId,
        category: input.category,
        eventKey: input.eventKey,
        title,
        message,
        data: input.data ?? null,
        actionUrl: input.actionUrl ?? null,
        priority: input.priority ?? NotificationPriority.NORMAL,
      });

      const savedNotification = await notificationRepository.save(
        notification,
      );

      const deliveries: NotificationDelivery[] = [];

      for (const channel of input.channels) {
        const enabled = await this.isChannelEnabled(
          m,
          input.userId,
          input.category,
          channel,
          input.eventKey,
        );

        if (!enabled) {
          continue;
        }

        const recipient =
          channel === NotificationChannel.EMAIL
            ? (input.recipientEmail ?? user.email)
            : input.userId;

        const delivery = deliveryRepository.create({
          notificationId: savedNotification.id,
          channel,
          recipient,
          status: NotificationDeliveryStatus.PENDING,
          maxAttempts: 5,
        });

        const savedDelivery = await deliveryRepository.save(delivery);

        const idempotencyKey =
          input.idempotencyKey ??
          `notification:${input.eventKey}:${input.userId}:${channel}`;

        const outbox = this.outboxService.createOutbox(
          {
            eventKey: input.eventKey,
            aggregateType: 'Notification',
            aggregateId: savedNotification.id,
            idempotencyKey,
            payload: {
              notificationId: savedNotification.id,
              deliveryId: savedDelivery.id,
              channel,
              recipient,
              eventKey: input.eventKey,
              title,
              message,
              subject: title,
              html:
                channel === NotificationChannel.EMAIL
                  ? (html ?? input.message)
                  : undefined,
            },
          },
          m,
        );

        await outboxRepository.save(outbox);

        deliveries.push(savedDelivery);
      }

      return { notification: savedNotification, deliveries };
    };

    if (manager) {
      return execute(manager);
    }

    return this.dataSource.transaction(async (m) => execute(m));
  }

  async create(
    input: LegacyNotificationInput,
    manager?: EntityManager,
  ): Promise<{ message: string; data: Notification }> {
    const { notification } = await this.sendNotification(
      {
        userId: input.recipientId,
        category: input.type,
        eventKey:
          (input.metadata?.eventKey as string | undefined) ??
          String(input.type),
        title: input.title,
        message: input.message,
        data: input.metadata ?? null,
        actionUrl: null,
        priority:
          (input.priority as NotificationPriority | undefined) ??
          NotificationPriority.NORMAL,
        channels: [input.channel ?? NotificationChannel.IN_APP],
        mandatory: false,
      },
      manager,
    );

    return {
      message: 'Notification created successfully.',
      data: notification,
    };
  }

  async findAll(userId: string, query: QueryNotificationsDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const queryBuilder = this.notificationRepository
      .createQueryBuilder('notification')
      .innerJoin(
        'notification.deliveries',
        'delivery',
        'delivery.channel = :channel',
        { channel: NotificationChannel.IN_APP },
      )
      .addSelect(['delivery.id', 'delivery.readAt'])
      .where('notification.userId = :userId', { userId })
      .orderBy('notification.createdAt', 'DESC')
      .addOrderBy('notification.id', 'DESC')
      .skip(skip)
      .take(limit);

    if (query.category) {
      queryBuilder.andWhere(
        'notification.category = :category',
        { category: query.category },
      );
    }

    if (query.unreadOnly) {
      queryBuilder.andWhere('delivery.readAt IS NULL');
    }

    const [notifications, total] = await queryBuilder.getManyAndCount();

    return {
      items: notifications.map((notification) => {
        const inAppDelivery = notification.deliveries?.[0];

        return {
          id: notification.id,
          category: notification.category,
          eventKey: notification.eventKey,
          title: notification.title,
          message: notification.message,
          data: notification.data,
          actionUrl: notification.actionUrl,
          priority: notification.priority,
          createdAt: notification.createdAt,
          isRead: Boolean(inAppDelivery?.readAt),
          readAt: inAppDelivery?.readAt ?? null,
        };
      }),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(userId: string, notificationId: string) {
    const notification = await this.notificationRepository
      .createQueryBuilder('notification')
      .innerJoinAndSelect(
        'notification.deliveries',
        'delivery',
        'delivery.channel = :channel',
        { channel: NotificationChannel.IN_APP },
      )
      .where('notification.id = :notificationId', { notificationId })
      .andWhere('notification.userId = :userId', { userId })
      .getOne();

    if (!notification) {
      throw new NotFoundException('Notification not found.');
    }

    const delivery = notification.deliveries[0];

    return {
      id: notification.id,
      category: notification.category,
      eventKey: notification.eventKey,
      title: notification.title,
      message: notification.message,
      data: notification.data,
      actionUrl: notification.actionUrl,
      priority: notification.priority,
      createdAt: notification.createdAt,
      isRead: Boolean(delivery?.readAt),
      readAt: delivery?.readAt ?? null,
    };
  }

  async hide(userId: string, notificationId: string) {
    const result = await this.notificationRepository.softDelete({
      id: notificationId,
      userId,
    });

    if (!result.affected) {
      throw new NotFoundException('Notification not found.');
    }

    return {
      message: 'Notification hidden successfully.',
      notificationId,
    };
  }

  async getUnreadCount(userId: string) {
    const count = await this.deliveryRepository.count({
      where: {
        notification: { userId },
        channel: NotificationChannel.IN_APP,
        readAt: IsNull(),
      },
    });

    return {
      data: { unreadCount: count },
    };
  }

  async markAsRead(notificationId: string, userId: string) {
    const delivery = await this.deliveryRepository.findOne({
      where: {
        notification: { id: notificationId, userId },
        channel: NotificationChannel.IN_APP,
      },
      relations: { notification: true },
    });

    if (!delivery) {
      throw new NotFoundException('Notification not found.');
    }

    delivery.readAt = new Date();
    const saved = await this.deliveryRepository.save(delivery);

    return {
      message: 'Notification marked as read.',
      data: saved,
    };
  }

  async markAllAsRead(userId: string) {
    await this.deliveryRepository.update(
      {
        notification: { userId },
        channel: NotificationChannel.IN_APP,
      },
      {
        readAt: new Date(),
      },
    );

    return {
      message: 'All notifications marked as read.',
    };
  }

  async getPreferences(userId: string) {
    return this.preferenceService.getPreferences(userId);
  }

  async updatePreferences(
    userId: string,
    body: UpdateNotificationPreferencesDto,
  ) {
    return this.preferenceService.updatePreferences(userId, body);
  }
}
