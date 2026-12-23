import {
  Injectable,
  Logger,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Interval } from '@nestjs/schedule';
import { Repository } from 'typeorm';

import { NotificationOutbox } from '../entities/notification-outbox.entity.js';
import { NotificationOutboxStatus } from '../common/enums/notification.enums.js';
import { OutboxService } from './outbox.service.js';
import { NotificationQueueService } from '../queue/notification-queue.service.js';

function sanitizeError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return String(error);
}

@Injectable()
export class OutboxProcessor {
  private readonly logger = new Logger(OutboxProcessor.name);

  constructor(
    @InjectRepository(NotificationOutbox)
    private readonly outboxRepository: Repository<NotificationOutbox>,

    private readonly outboxService: OutboxService,

    private readonly queueService: NotificationQueueService,
  ) {}

  @Interval(30000)
  async publishPendingOutbox(): Promise<void> {
    const claimed = await this.outboxService.claimPending(50);

    for (const outbox of claimed) {
      try {
        // Publish a single delivery job per outbox record. The delivery
        // processor reads the channel and recipient from the database.
        const payload = outbox.payload as {
          deliveryId: string;
        };

        await this.queueService.addDeliveryJob(payload.deliveryId);

        await this.outboxService.markPublished(outbox.id);

        this.logger.log(
          `Published outbox event ${outbox.idempotencyKey} to delivery queue.`,
        );
      } catch (error) {
        const backoffMs = 30000 * Math.pow(4, Math.max(0, outbox.attempts));
        await this.outboxService.markPendingRetry(
          outbox.id,
          String((error as Error)?.message ?? error),
          new Date(Date.now() + backoffMs),
        );

        this.logger.error(
          `Failed to publish outbox event ${outbox.idempotencyKey}: ${sanitizeError(error)}`,
        );
      }
    }
  }
}
