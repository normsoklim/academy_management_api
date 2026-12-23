import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { NotificationDelivery } from '../entities/notification-delivery.entity.js';
import {
  NotificationChannel,
  NotificationDeliveryStatus,
} from '../common/enums/notification.enums.js';

@Injectable()
export class NotificationMonitoringStatisticsService {
  constructor(
    @InjectRepository(NotificationDelivery)
    private readonly deliveryRepository: Repository<NotificationDelivery>,
  ) {}

  async getOverview() {
    const raw = await this.deliveryRepository
      .createQueryBuilder('delivery')
      .select('COUNT(*)', 'total')
      .addSelect(
        `COUNT(*) FILTER (WHERE delivery.status = 'SENT')`,
        'sent',
      )
      .addSelect(
        `COUNT(*) FILTER (WHERE delivery.status = 'DELIVERED')`,
        'delivered',
      )
      .addSelect(
        `COUNT(*) FILTER (WHERE delivery.status = 'FAILED')`,
        'failed',
      )
      .addSelect(
        `COUNT(*) FILTER (WHERE delivery.status = 'PENDING')`,
        'pending',
      )
      .addSelect(
        `COUNT(*) FILTER (WHERE delivery.status = 'PROCESSING')`,
        'processing',
      )
      .addSelect(
        `COUNT(*) FILTER (WHERE delivery.channel = 'EMAIL')`,
        'email',
      )
      .addSelect(
        `COUNT(*) FILTER (WHERE delivery.channel = 'IN_APP')`,
        'inApp',
      )
      .getRawOne();

    const total = Number(raw.total ?? 0);
    const sent = Number(raw.sent ?? 0);
    const delivered = Number(raw.delivered ?? 0);
    const successful = sent + delivered;

    return {
      total,
      email: Number(raw.email ?? 0),
      inApp: Number(raw.inApp ?? 0),
      sent,
      delivered,
      failed: Number(raw.failed ?? 0),
      pending: Number(raw.pending ?? 0),
      processing: Number(raw.processing ?? 0),
      successRate:
        total > 0
          ? Number(((successful / total) * 100).toFixed(2))
          : 0,
    };
  }

  async getChannelStatistics() {
    return this.deliveryRepository
      .createQueryBuilder('delivery')
      .select('delivery.channel', 'channel')
      .addSelect('delivery.status', 'status')
      .addSelect('COUNT(*)', 'total')
      .groupBy('delivery.channel')
      .addGroupBy('delivery.status')
      .orderBy('delivery.channel')
      .getRawMany();
  }
}
