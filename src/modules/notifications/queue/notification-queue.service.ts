import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import { Redis } from 'ioredis';

import { ConfigService } from '@nestjs/config';

import {
  NOTIFICATION_QUEUES,
  NOTIFICATION_JOB_NAMES,
} from './constants/notification-queue.constants.js';

export interface OutboxJobData {
  outboxId: string;
}

export interface DeliveryJobData {
  deliveryId: string;
  channel?: string;
  recipient?: string;
  eventKey?: string;
  title?: string;
  message?: string;
  subject?: string | null;
  html?: string | null;
}

export interface ScheduledJobData {
  scheduleId: string;
}

function createRedisConnection(configService: ConfigService): Redis {
  return new Redis({
    host: configService.get<string>('REDIS_HOST', 'localhost'),
    port: Number(configService.get('REDIS_PORT', 6379)),
    password: configService.get<string>('REDIS_PASSWORD') || undefined,
    db: Number(configService.get('REDIS_DB', 0)),
    lazyConnect: true,
    maxRetriesPerRequest: 3,
  });
}

@Injectable()
export class NotificationQueueService implements OnModuleDestroy {
  private readonly logger = new Logger(NotificationQueueService.name);

  private readonly outboxQueue: Queue<OutboxJobData>;
  private readonly deliveryQueue: Queue<DeliveryJobData>;
  private readonly connection: Redis;

  constructor(private readonly configService: ConfigService) {
    this.connection = createRedisConnection(configService);

    this.outboxQueue = new Queue<OutboxJobData>(NOTIFICATION_QUEUES.OUTBOX, {
      connection: this.connection,
      defaultJobOptions: {
        attempts: 5,
        backoff: {
          type: 'exponential',
          delay: 5000,
        },
        removeOnComplete: 1000,
        removeOnFail: false,
      },
    });

    this.deliveryQueue = new Queue<DeliveryJobData>(
      NOTIFICATION_QUEUES.DELIVERY,
      {
        connection: this.connection,
        defaultJobOptions: {
          attempts: 5,
          backoff: {
            type: 'exponential',
            delay: 5000,
          },
          removeOnComplete: 1000,
          removeOnFail: false,
        },
      },
    );
  }

  getOutboxQueue(): Queue<OutboxJobData> {
    return this.outboxQueue;
  }

  getDeliveryQueue(): Queue<DeliveryJobData> {
    return this.deliveryQueue;
  }

  getRedisConnection(): Redis {
    return this.connection;
  }

  async addOutboxJob(outboxId: string): Promise<void> {
    await this.outboxQueue.add(
      NOTIFICATION_JOB_NAMES.PROCESS_OUTBOX,
      { outboxId },
      {
        jobId: `outbox-${outboxId}`,
      },
    );
  }

  async addDeliveryJob(deliveryId: string): Promise<void> {
    await this.deliveryQueue.add(
      NOTIFICATION_JOB_NAMES.PROCESS_DELIVERY,
      { deliveryId },
      {
        jobId: `delivery-${deliveryId}`,
      },
    );
  }

  async addEmailJob(data: DeliveryJobData): Promise<void> {
    await this.deliveryQueue.add(NOTIFICATION_JOB_NAMES.SEND_EMAIL, data, {
      jobId: `email-${data.deliveryId}`,
    });
  }

  async addInAppJob(data: DeliveryJobData): Promise<void> {
    await this.deliveryQueue.add(NOTIFICATION_JOB_NAMES.SEND_IN_APP, data, {
      jobId: `in-app-${data.deliveryId}`,
    });
  }

  async addScheduledNotificationJob(scheduleId: string): Promise<void> {
    await this.deliveryQueue.add(
      NOTIFICATION_JOB_NAMES.PROCESS_SCHEDULED_NOTIFICATION,
      { scheduleId } as unknown as DeliveryJobData,
      {
        jobId: `scheduled-${scheduleId}`,
      },
    );
  }

  async onModuleDestroy(): Promise<void> {
    await this.outboxQueue.close();
    await this.deliveryQueue.close();
    await this.connection.quit();
  }
}
