import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { NotificationAnalyticsFilterDto } from '../dto/notification-analytics-filter.dto.js';
import { NotificationTrendFilterDto } from '../dto/notification-trend-filter.dto.js';
import {
  NotificationOverview,
  NotificationTrend,
  NotificationCategoryDistribution,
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
export class NotificationAnalyticsService {
  constructor(private readonly dataSource: DataSource) {}

  async getOverview(
    filter: NotificationAnalyticsFilterDto,
  ): Promise<NotificationOverview> {
    const { start, end } = parseDateBoundaries(
      filter.startDate,
      filter.endDate,
    );

    const params: unknown[] = [];
    let where = 'WHERE n.deleted_at IS NULL';

    if (start) {
      params.push(start);
      where += ` AND n.created_at >= $${params.length}`;
    }

    if (end) {
      params.push(end);
      where += ` AND n.created_at < $${params.length}`;
    }

    if (filter.category) {
      params.push(filter.category);
      where += ` AND n.category = $${params.length}`;
    }

    const raw = await this.dataSource.query(
      `
        SELECT
          COUNT(DISTINCT n.id) AS total_notifications,
          COUNT(DISTINCT CASE WHEN d.channel = 'EMAIL' THEN n.id END) AS email_notifications,
          COUNT(DISTINCT CASE WHEN d.channel = 'IN_APP' THEN n.id END) AS in_app_notifications
        FROM notifications n
        LEFT JOIN notification_deliveries d ON d.notification_id = n.id
        ${where}
      `,
      params,
    );

    const row = raw[0] ?? {};

    return {
      totalNotifications: Number(row.total_notifications ?? 0),
      emailNotifications: Number(row.email_notifications ?? 0),
      inAppNotifications: Number(row.in_app_notifications ?? 0),
      sent: 0,
      delivered: 0,
      failed: 0,
      pending: 0,
      processing: 0,
      read: 0,
      unread: 0,
      deliverySuccessRate: 0,
      averageAttempts: 0,
    };
  }

  async getVolumeTrends(
    filter: NotificationTrendFilterDto,
  ): Promise<NotificationTrend> {
    const { start, end } = parseDateBoundaries(
      filter.startDate,
      filter.endDate,
    );

    const groupBy = filter.groupBy ?? 'day';

    const truncUnit =
      groupBy === 'week' ? 'week' : groupBy === 'month' ? 'month' : 'day';

    const params: unknown[] = [];
    let where = 'WHERE n.deleted_at IS NULL';

    if (start) {
      params.push(start);
      where += ` AND n.created_at >= $${params.length}`;
    }

    if (end) {
      params.push(end);
      where += ` AND n.created_at < $${params.length}`;
    }

    const rows = await this.dataSource.query(
      `
        SELECT
          DATE_TRUNC('${truncUnit}', n.created_at AT TIME ZONE 'Asia/Phnom_Penh') AS period,
          COUNT(*) AS total_notifications
        FROM notifications n
        ${where}
        GROUP BY period
        ORDER BY period ASC
      `,
      params,
    );

    return {
      groupBy,
      data: rows.map((row: { period: Date; total_notifications: string }) => ({
        period: row.period.toISOString(),
        totalNotifications: Number(row.total_notifications ?? 0),
      })),
    };
  }

  async getCategoryDistribution(
    filter: NotificationAnalyticsFilterDto,
  ): Promise<NotificationCategoryDistribution[]> {
    const { start, end } = parseDateBoundaries(
      filter.startDate,
      filter.endDate,
    );

    const params: unknown[] = [];
    let where = 'WHERE n.deleted_at IS NULL';

    if (start) {
      params.push(start);
      where += ` AND n.created_at >= $${params.length}`;
    }

    if (end) {
      params.push(end);
      where += ` AND n.created_at < $${params.length}`;
    }

    if (filter.channel) {
      params.push(filter.channel);
      where += ` AND EXISTS (
        SELECT 1 FROM notification_deliveries d
        WHERE d.notification_id = n.id AND d.channel = $${params.length}
      )`;
    }

    const rows = await this.dataSource.query(
      `
        SELECT n.category AS category, COUNT(*) AS total
        FROM notifications n
        ${where}
        GROUP BY n.category
        ORDER BY total DESC
      `,
      params,
    );

    return rows.map((row: { category: string; total: string }) => ({
      category: row.category,
      total: Number(row.total ?? 0),
    }));
  }
}
