import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Worker } from 'bullmq';
import type { Job } from 'bullmq';
import { Repository } from 'typeorm';

import { NotificationDelivery } from '../entities/notification-delivery.entity.js';
import { NotificationDeliveryAttempt } from '../entities/notification-delivery-attempt.entity.js';
import {
  NotificationAttemptStatus,
  NotificationChannel,
  NotificationDeliveryStatus,
} from '../common/enums/notification.enums.js';
import type { EmailProvider } from '../providers/email/email-provider.interface.js';
import { InAppNotificationService } from '../providers/in-app/in-app.service.js';
import { NotificationQueueService } from './notification-queue.service.js';

const TERMINAL_STATUSES = [
  NotificationDeliveryStatus.SENT,
  NotificationDeliveryStatus.DELIVERED,
  NotificationDeliveryStatus.FAILED,
  NotificationDeliveryStatus.CANCELLED,
];

function sanitizeError(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }

  return String(error);
}

@Injectable()
export class NotificationProcessor implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationProcessor.name);
  private worker: Worker | null = null;

  constructor(
    private readonly queueService: NotificationQueueService,

    @InjectRepository(NotificationDelivery)
    private readonly deliveryRepository: Repository<NotificationDelivery>,

    @InjectRepository(NotificationDeliveryAttempt)
    private readonly attemptRepository: Repository<NotificationDeliveryAttempt>,

    @Inject('EMAIL_PROVIDER')
    private readonly emailProvider: EmailProvider,

    private readonly inAppService: InAppNotificationService,
  ) {}

  async onModuleInit(): Promise<void> {
    const connection = this.queueService.getRedisConnection();

    this.worker = new Worker(
      this.queueService.getDeliveryQueue().name,
      async (job: Job<Record<string, unknown>>) => {
        await this.processJob(job);
      },
      { connection },
    );

    this.worker.on('completed', (job) => {
      this.logger.log(
        `Delivery job ${job.id} (${job.name}) completed for delivery ${job.data?.deliveryId}.`,
      );
    });

    this.worker.on('failed', (job, error) => {
      this.logger.error(
        `Delivery job ${job?.id} (${job?.name}) failed: ${sanitizeError(error)}`,
      );
    });

    this.worker.on('error', (error) => {
      this.logger.error(
        `Delivery worker error: ${sanitizeError(error)}`,
      );
    });
  }

  async onModuleDestroy(): Promise<void> {
    if (this.worker) {
      await this.worker.close();
      this.worker = null;
    }
  }

  private async processJob(job: Job<Record<string, unknown>>): Promise<void> {
    const jobId = job.id ?? 'unknown';
    const jobName = job.name ?? 'unknown';
    const data = job.data as { deliveryId: string };

    const { deliveryId } = data;

    if (jobName !== 'process-delivery') {
      this.logger.warn(`Unsupported job: ${jobName}; skipping job ${jobId}.`);
      return;
    }

    const delivery = await this.deliveryRepository.findOne({
      where: { id: deliveryId },
      relations: { notification: true },
    });

    if (!delivery) {
      this.logger.warn(`Delivery ${deliveryId} not found; skipping job ${jobId}.`);
      return;
    }

    if (TERMINAL_STATUSES.includes(delivery.status)) {
      this.logger.log(
        `Delivery ${deliveryId} already in terminal state ${delivery.status}; skipping job ${jobId}.`,
      );
      return;
    }

    delivery.status = NotificationDeliveryStatus.PROCESSING;
    delivery.attempts += 1;
    await this.deliveryRepository.save(delivery);

    try {
      if (delivery.channel === NotificationChannel.EMAIL) {
        await this.deliverEmail(delivery);
      } else if (delivery.channel === NotificationChannel.IN_APP) {
        await this.deliverInApp(delivery);
      } else {
        throw new Error(`Unsupported channel: ${delivery.channel}`);
      }

      await this.recordAttempt(
        delivery,
        delivery.attempts,
        NotificationAttemptStatus.SUCCESS,
        null,
        null,
        delivery.providerMessageId ?? null,
      );
    } catch (error) {
      const message = sanitizeError(error);
      delivery.lastError = message;

      await this.recordAttempt(
        delivery,
        delivery.attempts,
        NotificationAttemptStatus.FAILED,
        null,
        message,
        null,
      );

      if (delivery.attempts >= delivery.maxAttempts) {
        delivery.status = NotificationDeliveryStatus.FAILED;
        delivery.failedAt = new Date();
        await this.deliveryRepository.save(delivery);
        return;
      }

      delivery.nextRetryAt = new Date(
        Date.now() + this.backoffDelay(delivery.attempts),
      );
      await this.deliveryRepository.save(delivery);

      throw error;
    }
  }

  private async deliverEmail(delivery: NotificationDelivery): Promise<void> {
    const notification = delivery.notification;
    if (!notification) {
      throw new Error('Notification record not found.');
    }

    const result = await this.emailProvider.sendEmail({
      to: delivery.recipient,
      subject: notification.title,
      html: this.wrapHtml(notification.message),
      text: notification.message,
    });

    if (!result.accepted) {
      throw new Error('Email provider did not accept the message.');
    }

    delivery.status = NotificationDeliveryStatus.SENT;
    delivery.sentAt = new Date();
    delivery.providerMessageId = result.messageId ?? null;
    await this.deliveryRepository.save(delivery);
  }

  private async deliverInApp(delivery: NotificationDelivery): Promise<void> {
    await this.inAppService.markDelivered(delivery.id);

    delivery.status = NotificationDeliveryStatus.DELIVERED;
    delivery.deliveredAt = new Date();
    await this.deliveryRepository.save(delivery);
  }

  private wrapHtml(message: string): string {
    return `<p>${message.replace(/\n/g, '<br>')}</p>`;
  }

  private backoffDelay(attempt: number): number {
    // 30s, 2min, 10min, 30min ...
    return 30000 * Math.pow(4, Math.max(0, attempt - 1));
  }

  private async recordAttempt(
    delivery: NotificationDelivery,
    attemptNumber: number,
    status: NotificationAttemptStatus,
    errorCode: string | null,
    errorMessage: string | null,
    providerMessageId: string | null,
  ): Promise<void> {
    const attempt = this.attemptRepository.create({
      deliveryId: delivery.id,
      attemptNumber,
      status,
      errorCode,
      errorMessage,
      providerMessageId,
      attemptedAt: new Date(),
    });

    await this.attemptRepository.save(attempt);
  }
}
