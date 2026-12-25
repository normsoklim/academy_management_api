import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import { NotificationOutbox } from '../entities/notification-outbox.entity.js';
import { NotificationOutboxStatus } from '../common/enums/notification.enums.js';

export interface CreateOutboxInput {
  eventKey: string;
  aggregateType: string;
  aggregateId: string;
  idempotencyKey: string;
  payload: Record<string, unknown>;
}

@Injectable()
export class OutboxService {
  constructor(
    @InjectRepository(NotificationOutbox)
    private readonly outboxRepository: Repository<NotificationOutbox>,
  ) {}

  createOutbox(
    input: CreateOutboxInput,
    manager?: EntityManager,
  ): NotificationOutbox {
    const repository = manager
      ? manager.getRepository(NotificationOutbox)
      : this.outboxRepository;

    return repository.create({
      eventKey: input.eventKey,
      aggregateType: input.aggregateType,
      aggregateId: input.aggregateId,
      idempotencyKey: input.idempotencyKey,
      payload: input.payload,
      status: NotificationOutboxStatus.PENDING,
      attempts: 0,
    });
  }

  async save(outbox: NotificationOutbox, manager?: EntityManager) {
    const repository = manager
      ? manager.getRepository(NotificationOutbox)
      : this.outboxRepository;

    return repository.save(outbox);
  }

  async findPending(limit = 100) {
    return this.outboxRepository.find({
      where: {
        status: NotificationOutboxStatus.PENDING,
      },
      order: { createdAt: 'ASC' },
      take: limit,
    });
  }

  async claimPending(limit = 100): Promise<NotificationOutbox[]> {
    const claimed = await this.outboxRepository.query(
      `WITH updated AS (
         UPDATE notification_outbox
         SET status = $1, attempts = attempts + 1, updated_at = now()
         WHERE status = $2
           AND (next_retry_at IS NULL OR next_retry_at <= now())
         RETURNING *
       )
       SELECT * FROM updated LIMIT $3`,
      [
        NotificationOutboxStatus.PROCESSING,
        NotificationOutboxStatus.PENDING,
        limit,
      ],
    );

    return (claimed ?? []).map(
      (row: Record<string, unknown>) =>
        this.outboxRepository.create(row as Record<string, unknown>),
    );
  }

  async markPublished(id: string): Promise<NotificationOutbox> {
    const outbox = await this.outboxRepository.findOne({ where: { id } });

    if (!outbox) {
      throw new NotFoundException('Outbox record not found.');
    }

    outbox.status = NotificationOutboxStatus.PUBLISHED;
    outbox.processedAt = new Date();
    outbox.lastError = null;

    return this.outboxRepository.save(outbox);
  }

  async markFailed(
    id: string,
    error: string | null,
  ): Promise<NotificationOutbox> {
    const outbox = await this.outboxRepository.findOne({ where: { id } });

    if (!outbox) {
      throw new NotFoundException('Outbox record not found.');
    }

    outbox.status = NotificationOutboxStatus.FAILED;
    outbox.processedAt = new Date();
    outbox.lastError = error ?? null;

    return this.outboxRepository.save(outbox);
  }

  async markPendingRetry(
    id: string,
    error: string | null,
    nextRetryAt: Date,
  ): Promise<NotificationOutbox> {
    const outbox = await this.outboxRepository.findOne({ where: { id } });

    if (!outbox) {
      throw new NotFoundException('Outbox record not found.');
    }

    outbox.status = NotificationOutboxStatus.PENDING;
    outbox.nextRetryAt = nextRetryAt;
    outbox.lastError = error ?? null;
    outbox.processedAt = null;

    return this.outboxRepository.save(outbox);
  }
}
