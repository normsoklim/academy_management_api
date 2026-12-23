import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';

import { User } from '../../users/entities/user.entity.js';
import { Notification } from '../entities/notification.entity.js';
import { NotificationDelivery } from '../entities/notification-delivery.entity.js';
import { NotificationOutbox } from '../entities/notification-outbox.entity.js';
import {
  NotificationChannel,
  NotificationDeliveryStatus,
  NotificationOutboxStatus,
  NotificationPriority,
} from '../common/enums/notification.enums.js';
import {
  CreateNotificationInput,
  CreateNotificationResult,
} from './interfaces/create-notification.interface.js';

@Injectable()
export class NotificationCoreService {
  constructor(private readonly dataSource: DataSource) {}

  async create(
    input: CreateNotificationInput,
  ): Promise<CreateNotificationResult> {
    this.validateCreateInput(input);

    try {
      return await this.dataSource.transaction(async (manager) => {
        const userRepository = manager.getRepository(User);
        const notificationRepository =
          manager.getRepository(Notification);
        const deliveryRepository =
          manager.getRepository(NotificationDelivery);
        const outboxRepository =
          manager.getRepository(NotificationOutbox);

        const user = await userRepository.findOne({
          where: { id: input.userId },
        });

        if (!user || user.deletedAt) {
          throw new NotFoundException(
            'Notification recipient was not found.',
          );
        }

        const existingOutbox = await outboxRepository.findOne({
          where: { idempotencyKey: input.idempotencyKey },
        });

        if (existingOutbox) {
          const payload = existingOutbox.payload as {
            notificationId?: unknown;
            deliveryIds?: unknown;
          } | null;

          if (
            payload &&
            typeof payload.notificationId === 'string' &&
            Array.isArray(payload.deliveryIds)
          ) {
            return {
              notificationId: payload.notificationId,
              deliveryIds: payload.deliveryIds as string[],
              outboxId: existingOutbox.id,
              alreadyExists: true,
            };
          }

          throw new BadRequestException(
            'Idempotency key already belongs to another notification.',
          );
        }

        const notification = notificationRepository.create({
          userId: user.id,
          category: input.category,
          eventKey: input.eventKey,
          title: input.title,
          message: input.message,
          data: input.data ?? {},
          actionUrl: input.actionUrl ?? null,
          priority: input.priority ?? NotificationPriority.NORMAL,
        });

        const savedNotification =
          await notificationRepository.save(notification);

        const deliveries = input.channels.map((channel) => {
          const recipient =
            channel === NotificationChannel.EMAIL
              ? user.email
              : user.id;

          if (
            channel === NotificationChannel.EMAIL &&
            !recipient
          ) {
            throw new BadRequestException(
              'The user does not have an email address.',
            );
          }

          return deliveryRepository.create({
            notificationId: savedNotification.id,
            channel,
            recipient,
            status: NotificationDeliveryStatus.PENDING,
            attempts: 0,
            maxAttempts: 5,
          });
        });

        const savedDeliveries =
          await deliveryRepository.save(deliveries);

        const outbox = outboxRepository.create({
          eventKey: 'NOTIFICATION_CREATED',
          aggregateType: 'NOTIFICATION',
          aggregateId: savedNotification.id,
          idempotencyKey: input.idempotencyKey,
          payload: {
            notificationId: savedNotification.id,
            deliveryIds: savedDeliveries.map(
              (delivery) => delivery.id,
            ),
          },
          status: NotificationOutboxStatus.PENDING,
          attempts: 0,
        });

        const savedOutbox =
          await outboxRepository.save(outbox);

        return {
          notificationId: savedNotification.id,
          deliveryIds: savedDeliveries.map(
            (delivery) => delivery.id,
          ),
          outboxId: savedOutbox.id,
          alreadyExists: false,
        };
      });
    } catch (error) {
      if (this.isIdempotencyConstraintViolation(error)) {
        return this.findExistingCreateResult(input.idempotencyKey);
      }

      throw error;
    }
  }

  private validateCreateInput(input: CreateNotificationInput): void {
    if (!input.channels?.length) {
      throw new BadRequestException(
        'At least one notification channel is required.',
      );
    }

    if (new Set(input.channels).size !== input.channels.length) {
      throw new BadRequestException(
        'Duplicate notification channels are not allowed.',
      );
    }

    if (!input.idempotencyKey?.trim()) {
      throw new BadRequestException(
        'An idempotency key is required.',
      );
    }

    if (!input.title?.trim() || !input.message?.trim()) {
      throw new BadRequestException(
        'Notification title and message are required.',
      );
    }
  }

  private isIdempotencyConstraintViolation(error: unknown): boolean {
    const databaseError = error as {
      code?: string;
      constraint?: string;
      driverError?: {
        code?: string;
        constraint?: string;
      };
    };

    const code =
      databaseError.driverError?.code ??
      databaseError.code;

    const constraint =
      databaseError.driverError?.constraint ??
      databaseError.constraint;

    return (
      code === '23505' &&
      constraint === 'UQ_notification_outbox_idempotency'
    );
  }

  private async findExistingCreateResult(
    idempotencyKey: string,
  ): Promise<CreateNotificationResult> {
    const outboxRepository =
      this.dataSource.getRepository(NotificationOutbox);

    const outbox = await outboxRepository.findOne({
      where: { idempotencyKey },
    });

    if (!outbox) {
      throw new BadRequestException(
        'Unable to retrieve the existing notification.',
      );
    }

    const payload = outbox.payload as {
      notificationId?: unknown;
      deliveryIds?: unknown;
    } | null;

    if (
      !payload ||
      typeof payload.notificationId !== 'string' ||
      !Array.isArray(payload.deliveryIds)
    ) {
      throw new BadRequestException(
        'The existing outbox record has an invalid payload.',
      );
    }

    return {
      notificationId: payload.notificationId,
      deliveryIds: payload.deliveryIds as string[],
      outboxId: outbox.id,
      alreadyExists: true,
    };
  }
}
