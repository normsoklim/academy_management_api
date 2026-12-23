import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';

import { Notification } from '../entities/notification.entity.js';
import { NotificationDelivery } from '../entities/notification-delivery.entity.js';
import { NotificationDeliveryAttempt } from '../entities/notification-delivery-attempt.entity.js';
import { NotificationHistoryQueryDto } from './dto/notification-history-query.dto.js';
import { NotificationDeliveryQueryDto } from './dto/notification-delivery-query.dto.js';
import { RetryNotificationDeliveryDto } from './dto/retry-notification-delivery.dto.js';
import { NotificationQueueService } from '../queue/notification-queue.service.js';
import { AuditLogsService } from '../../audit-logs/audit-logs.service.js';
import {
  NotificationChannel,
  NotificationDeliveryStatus,
} from '../common/enums/notification.enums.js';

@Injectable()
export class NotificationMonitoringService {
  constructor(
    private readonly dataSource: DataSource,

    @InjectRepository(Notification)
    private readonly notificationRepository: Repository<Notification>,

    @InjectRepository(NotificationDelivery)
    private readonly deliveryRepository: Repository<NotificationDelivery>,

    @InjectRepository(NotificationDeliveryAttempt)
    private readonly attemptRepository: Repository<NotificationDeliveryAttempt>,

    private readonly queueService: NotificationQueueService,

    private readonly auditLogsService: AuditLogsService,
  ) {}

  async getNotificationHistory(query: NotificationHistoryQueryDto) {
    const qb = this.notificationRepository
      .createQueryBuilder('notification')
      .leftJoinAndSelect('notification.deliveries', 'delivery')
      .orderBy('notification.createdAt', 'DESC')
      .addOrderBy('notification.id', 'DESC');

    if (query.category) {
      qb.andWhere('notification.category = :category', {
        category: query.category,
      });
    }

    if (query.eventKey) {
      qb.andWhere('notification.eventKey = :eventKey', {
        eventKey: query.eventKey,
      });
    }

    if (query.recipient) {
      qb.andWhere(
        'EXISTS (SELECT 1 FROM notification_deliveries d WHERE d.notification_id = notification.id AND d.recipient ILIKE :recipient)',
        { recipient: `%${query.recipient}%` },
      );
    }

    if (query.from) {
      qb.andWhere('notification.createdAt >= :from', {
        from: new Date(query.from),
      });
    }

    if (query.to) {
      qb.andWhere('notification.createdAt <= :to', {
        to: new Date(query.to),
      });
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const [items, total] = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getNotificationDetails(id: string) {
    const notification = await this.notificationRepository.findOne({
      where: { id },
      relations: {
        deliveries: true,
      },
    });

    if (!notification) {
      throw new NotFoundException('Notification not found.');
    }

    return notification;
  }

  async getDeliveryAttempts(deliveryId: string) {
    const delivery = await this.deliveryRepository.findOne({
      where: { id: deliveryId },
    });

    if (!delivery) {
      throw new NotFoundException('Notification delivery not found.');
    }

    return this.attemptRepository.find({
      where: { deliveryId },
      order: { attemptedAt: 'DESC' },
    });
  }

  async getFailedDeliveries(query: NotificationDeliveryQueryDto) {
    const qb = this.deliveryRepository
      .createQueryBuilder('delivery')
      .leftJoinAndSelect('delivery.notification', 'notification')
      .where('delivery.status = :status', {
        status: 'FAILED',
      })
      .orderBy('delivery.failedAt', 'DESC');

    if (query.channel) {
      qb.andWhere('delivery.channel = :channel', {
        channel: query.channel,
      });
    }

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const [items, total] = await qb
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      items,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async retryFailedDelivery(
    deliveryId: string,
    adminId: string,
    reason?: string,
  ) {
    const delivery = await this.dataSource.transaction(async (manager: EntityManager) => {
      const repository = manager.getRepository(NotificationDelivery);

      const current = await repository.findOne({
        where: { id: deliveryId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!current) {
        throw new NotFoundException(
          'Notification delivery not found.',
        );
      }

      if (current.status !== NotificationDeliveryStatus.FAILED) {
        throw new BadRequestException(
          'Only failed deliveries can be retried.',
        );
      }

      if (current.attempts >= current.maxAttempts) {
        throw new BadRequestException(
          'Maximum attempts reached. An authorized retry policy must reset the attempt counter.',
        );
      }

      current.status = NotificationDeliveryStatus.PENDING;
      current.nextRetryAt = null;
      current.failedAt = null;
      current.lastError = null;

      await repository.save(current);

      return current;
    });

    await this.queueService.addDeliveryJob(delivery.id);

    await this.auditLogsService.record(
      {
        actorUserId: adminId,
        action: 'NOTIFICATION_DELIVERY_RETRY',
        entityType: 'NOTIFICATION_DELIVERY',
        entityId: deliveryId,
        description: 'Manual notification delivery retry.',
        newValues: {
          deliveryId,
          reason: reason ?? null,
        },
      },
    );

    return {
      deliveryId: delivery.id,
      status: delivery.status,
      message: 'Retry job submitted.',
      reason: reason ?? null,
    };
  }
}
