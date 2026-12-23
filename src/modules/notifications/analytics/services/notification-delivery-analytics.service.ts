import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { NotificationAnalyticsFilterDto } from '../dto/notification-analytics-filter.dto.js';
import {
  NotificationChannelStatistics,
  NotificationDeliveryStatusDistribution,
  NotificationFailureStatistics,
  NotificationAttemptStatistics,
} from '../interfaces/notification-analytics.interfaces.js';

function parseDateBoundaries(
  startDate?: string,
  endDate?: string,
): { start?: Date; end?: Date } {
  const start = startDate ? new Date(startDate) : undefined;
  const end = endDate ? new Date(endDate) : undefined;

  if (start && isNaN(start.getTime())) {
    throw new Error('Invalid startDate');
  }

  if (end && isNaN(end.getTime())) {
    throw new Error('Invalid endDate');
  }

  if (start && end && start > end) {
    throw new Error('startDate must be before or equal to endDate');
  }

  const daysDiff =
    start && end
      ? (end.getTime() - start.getTime()) / (1000 * 60 * 60 * 24)
      : 0;

  if (daysDiff > 365) {
    throw new Error('Maximum reporting range is 365 days');
  }

  return { start, end };
}

@Injectable()
export class NotificationDeliveryAnalyticsService {
  constructor(private readonly dataSource: DataSource) {}

  async getChannelStatistics(
    filter: NotificationAnalyticsFilterDto,
  ): Promise<NotificationChannelStatistics[]> {
    const { start, end } = parseDateBoundaries(
      filter.startDate,
      filter.endDate,
    );

    const params: unknown[] = [];
    let where = 'WHERE d.created_at IS NOT NULL';

    if (start) {
      params.push(start);
      where += ` AND d.created_at >= $${params.length}`;
    }

    if (end) {
      params.push(end);
      where += ` AND d.created_at < $${params.length}`;
    }

    if (filter.channel) {
      params.push(filter.channel);
      where += ` AND d.channel = $${params.length}`;
    }

    if (filter.category) {
      params.push(filter.category);
      where += ` AND EXISTS (
        SELECT 1 FROM notifications n
        WHERE n.id = d.notification_id AND n.category = $${params.length}
      )`;
    }

    const rows = await this.dataSource.query(
      `
        SELECT
          d.channel AS channel,
          COUNT(*) AS total,
          COUNT(*) FILTER (WHERE d.status = 'SENT') AS sent,
          COUNT(*) FILTER (WHERE d.status = 'DELIVERED') AS delivered,
          COUNT(*) FILTER (WHERE d.status = 'FAILED') AS failed,
          COUNT(*) FILTER (WHERE d.status = 'PENDING') AS pending,
          COUNT(*) FILTER (WHERE d.status = 'PROCESSING') AS processing
        FROM notification_deliveries d
        ${where}
        GROUP BY d.channel
        ORDER BY d.channel
      `,
      params,
    );

    return rows.map(
      (row: {
        channel: string;
        total: string;
        sent: string;
        delivered: string;
        failed: string;
        pending: string;
        processing: string;
      }) => ({
        channel: row.channel,
        total: Number(row.total ?? 0),
        sent: Number(row.sent ?? 0),
        delivered: Number(row.delivered ?? 0),
        failed: Number(row.failed ?? 0),
        pending: Number(row.pending ?? 0),
        processing: Number(row.processing ?? 0),
      }),
    );
  }

  async getDeliveryStatusDistribution(
    filter: NotificationAnalyticsFilterDto,
  ): Promise<NotificationDeliveryStatusDistribution[]> {
    const { start, end } = parseDateBoundaries(
      filter.startDate,
      filter.endDate,
    );

    const params: unknown[] = [];
    let where = 'WHERE d.created_at IS NOT NULL';

    if (start) {
      params.push(start);
      where += ` AND d.created_at >= $${params.length}`;
    }

    if (end) {
      params.push(end);
      where += ` AND d.created_at < $${params.length}`;
    }

    if (filter.channel) {
      params.push(filter.channel);
      where += ` AND d.channel = $${params.length}`;
    }

    const rows = await this.dataSource.query(
      `
        SELECT d.status AS status, COUNT(*) AS total
        FROM notification_deliveries d
        ${where}
        GROUP BY d.status
        ORDER BY total DESC
      `,
      params,
    );

    return rows.map(
      (row: { status: string; total: string }) => ({
        status: row.status,
        total: Number(row.total ?? 0),
      }),
    );
  }

  async getFailureStatistics(
    filter: NotificationAnalyticsFilterDto,
  ): Promise<NotificationFailureStatistics> {
    const { start, end } = parseDateBoundaries(
      filter.startDate,
      filter.endDate,
    );

    const params: unknown[] = [];
    let where = "WHERE d.status = 'FAILED'";

    if (start) {
      params.push(start);
      where += ` AND d.created_at >= $${params.length}`;
    }

    if (end) {
      params.push(end);
      where += ` AND d.created_at < $${params.length}`;
    }

    if (filter.channel) {
      params.push(filter.channel);
      where += ` AND d.channel = $${params.length}`;
    }

    const rows = await this.dataSource.query(
      `
        SELECT
          d.channel AS channel,
          d.last_error AS last_error,
          COUNT(*) AS total
        FROM notification_deliveries d
        ${where}
        GROUP BY d.channel, d.last_error
        ORDER BY total DESC
      `,
      params,
    );

    const byChannel: Record<string, number> = {};
    const byErrorCode: Record<string, number> = {};
    let totalFailed = 0;

    for (const row of rows) {
      const count = Number(row.total ?? 0);
      totalFailed += count;
      byChannel[row.channel] = (byChannel[row.channel] ?? 0) + count;
      const errorKey = row.last_error ?? 'unknown';
      byErrorCode[errorKey] = (byErrorCode[errorKey] ?? 0) + count;
    }

    return {
      totalFailed,
      byChannel,
      byErrorCode,
    };
  }

  async getAttemptStatistics(
    filter: NotificationAnalyticsFilterDto,
  ): Promise<NotificationAttemptStatistics> {
    const { start, end } = parseDateBoundaries(
      filter.startDate,
      filter.endDate,
    );

    const params: unknown[] = [];
    let where = 'WHERE a.created_at IS NOT NULL';

    if (start) {
      params.push(start);
      where += ` AND a.created_at >= $${params.length}`;
    }

    if (end) {
      params.push(end);
      where += ` AND a.created_at < $${params.length}`;
    }

    const rows = await this.dataSource.query(
      `
        SELECT
          COUNT(*) AS total_attempts,
          COUNT(*) FILTER (WHERE a.status = 'SUCCESS') AS success_attempts,
          COUNT(*) FILTER (WHERE a.status = 'FAILED') AS failed_attempts,
          AVG(a.attempt_number) AS avg_attempts_per_delivery
        FROM notification_delivery_attempts a
        JOIN notification_deliveries d ON d.id = a.delivery_id
        ${where}
      `,
      params,
    );

    const row = rows[0] ?? {};

    return {
      totalAttempts: Number(row.total_attempts ?? 0),
      successAttempts: Number(row.success_attempts ?? 0),
      failedAttempts: Number(row.failed_attempts ?? 0),
      averageAttemptsPerDelivery: Number(row.avg_attempts_per_delivery ?? 0),
    };
  }
}
