import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { NotificationAnalyticsFilterDto } from '../dto/notification-analytics-filter.dto.js';
import {
  NotificationEngagement,
  NotificationScheduleStatistics,
  NotificationAutomationRuleStatistics,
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
export class NotificationEngagementAnalyticsService {
  constructor(private readonly dataSource: DataSource) {}

  async getEngagement(
    filter: NotificationAnalyticsFilterDto,
  ): Promise<NotificationEngagement> {
    const { start, end } = parseDateBoundaries(
      filter.startDate,
      filter.endDate,
    );

    const params: unknown[] = [];
    let where = "WHERE d.channel = 'IN_APP'";

    if (start) {
      params.push(start);
      where += ` AND d.created_at >= $${params.length}`;
    }

    if (end) {
      params.push(end);
      where += ` AND d.created_at < $${params.length}`;
    }

    const row = await this.dataSource.query(
      `
        SELECT
          COUNT(*) AS total_in_app,
          COUNT(*) FILTER (WHERE d.read_at IS NOT NULL) AS read_count,
          COUNT(*) FILTER (WHERE d.read_at IS NULL) AS unread_count
        FROM notification_deliveries d
        ${where}
      `,
      params,
    );

    const r = row[0] ?? {};
    const totalInApp = Number(r.total_in_app ?? 0);
    const readCount = Number(r.read_count ?? 0);

    return {
      totalInApp,
      readCount,
      unreadCount: Number(r.unread_count ?? 0),
      readRate:
        totalInApp > 0 ? Number(((readCount / totalInApp) * 100).toFixed(2)) : 0,
    };
  }

  async getScheduleStatistics(
    filter: NotificationAnalyticsFilterDto,
  ): Promise<NotificationScheduleStatistics> {
    const { start, end } = parseDateBoundaries(
      filter.startDate,
      filter.endDate,
    );

    const params: unknown[] = [];
    let where = 'WHERE s.created_at IS NOT NULL';

    if (start) {
      params.push(start);
      where += ` AND s.created_at >= $${params.length}`;
    }

    if (end) {
      params.push(end);
      where += ` AND s.created_at < $${params.length}`;
    }

    const rows = await this.dataSource.query(
      `
        SELECT s.status AS status, COUNT(*) AS total
        FROM notification_schedules s
        ${where}
        GROUP BY s.status
      `,
      params,
    );

    const stats: Record<string, number> = {};
    let totalScheduled = 0;

    for (const row of rows) {
      const count = Number(row.total ?? 0);
      totalScheduled += count;
      stats[row.status] = count;
    }

    return {
      totalScheduled,
      pendingScheduled: stats.PENDING ?? 0,
      processingScheduled: stats.PROCESSING ?? 0,
      completedScheduled: stats.COMPLETED ?? 0,
      failedScheduled: stats.FAILED ?? 0,
      cancelledScheduled: stats.CANCELLED ?? 0,
    };
  }

  async getAutomationRuleStatistics(): Promise<
    NotificationAutomationRuleStatistics
  > {
    const rows = await this.dataSource.query(
      `
        SELECT is_active AS is_active, COUNT(*) AS total
        FROM notification_automation_rules
        GROUP BY is_active
      `,
    );

    const stats: Record<string, number> = {};
    let totalRules = 0;

    for (const row of rows) {
      const count = Number(row.total ?? 0);
      totalRules += count;
      stats[String(row.is_active)] = count;
    }

    return {
      totalRules,
      activeRules: stats.true ?? 0,
      inactiveRules: stats.false ?? 0,
    };
  }
}
