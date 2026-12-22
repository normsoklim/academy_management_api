import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import { NotificationOutbox } from '../../../notifications/entities/notification-outbox.entity.js';
import { LmsNotificationType } from '../enums/lms-notification-type.enum.js';
import {
  NotificationChannel,
  NotificationOutboxStatus,
} from '../../../notifications/enums/notification-enums.js';

@Injectable()
export class LmsNotificationService {
  constructor(
    @InjectRepository(NotificationOutbox)
    private readonly outboxRepository: Repository<NotificationOutbox>,
  ) {}

  /**
   * Publishes an LMS notification event to the outbox for asynchronous delivery.
   * When a manager is provided, the outbox record is created within the same
   * transaction as the triggering LMS operation.
   */
  async publish(
    input: {
      recipientId: string;
      type: LmsNotificationType;
      title: string;
      message: string;
      channel?: NotificationChannel;
      entityType?: string;
      entityId?: string;
      metadata?: Record<string, unknown>;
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
      channel: input.channel ?? NotificationChannel.IN_APP,
      status: NotificationOutboxStatus.PENDING,
      entityType: input.entityType ?? null,
      entityId: input.entityId ?? null,
      metadata: input.metadata ?? null,
      attempts: 0,
      maxAttempts: 3,
    });

    const saved = await repository.save(outbox);

    return {
      message: 'LMS notification queued for delivery.',
      data: saved,
    };
  }

  async findPending(limit = 100) {
    return this.outboxRepository.find({
      where: { status: NotificationOutboxStatus.PENDING },
      order: { createdAt: 'ASC' },
      take: limit,
    });
  }

  async markProcessed(
    outboxId: string,
    status: NotificationOutboxStatus,
    errorMessage?: string,
  ) {
    const outbox = await this.outboxRepository.findOne({
      where: { id: outboxId },
    });

    if (!outbox) {
      throw new NotFoundException('Outbox record not found.');
    }

    outbox.status = status;
    outbox.processedAt = new Date();
    outbox.attempts = outbox.attempts + 1;
    outbox.errorMessage = errorMessage ?? null;

    return this.outboxRepository.save(outbox);
  }
}
