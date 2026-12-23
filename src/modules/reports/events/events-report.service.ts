import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { EventReportFilterDto } from './dto/event-report-filter.dto.js';
import {
  EventOverview,
  EventTrend,
  EventRegistrationOverview,
  EventRegistrationTrend,
  EventCategoryDistribution,
  EventTypeDistribution,
  PopularEvent,
  EventCapacityUtilization,
  EventParticipantDistribution,
  EventPerformance,
  EventGrowthReport,
} from './interfaces/event-report.interface.js';

const EVENT_DATE_BOUND = `
  ($1::date IS NULL OR e.event_start_at >= $1::date)
  AND ($2::date IS NULL OR e.event_start_at < ($2::date + INTERVAL '1 day'))
`;

const REG_DATE_BOUND = `
  ($1::date IS NULL OR er.registered_at >= $1::date)
  AND ($2::date IS NULL OR er.registered_at < ($2::date + INTERVAL '1 day'))
`;

const GROUP_BY_FORMAT = (groupBy: 'DAY' | 'WEEK' | 'MONTH'): string => {
  switch (groupBy) {
    case 'DAY':
      return "'YYYY-MM-DD'";
    case 'WEEK':
      return "'IYYY-IW'";
    default:
      return "'YYYY-MM'";
  }
};

@Injectable()
export class EventsReportService {
  constructor(private readonly dataSource: DataSource) {}

  async getOverview(
    filters: EventReportFilterDto,
  ): Promise<EventOverview> {
    const [row] = await this.dataSource.query<{
      total: string;
      draft: string;
      published: string;
      completed: string;
      cancelled: string;
    }[]>(
      `
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE e.status = 'DRAFT')::int AS draft,
        COUNT(*) FILTER (WHERE e.status = 'PUBLISHED')::int AS published,
        COUNT(*) FILTER (WHERE e.status = 'COMPLETED')::int AS completed,
        COUNT(*) FILTER (WHERE e.status = 'CANCELLED')::int AS cancelled
      FROM events e
      WHERE e.deleted_at IS NULL
        AND ${EVENT_DATE_BOUND}
        AND ($3::uuid IS NULL OR e.category_id = $3)
        AND ($4::text IS NULL OR e.event_type = $4)
        AND ($5::uuid IS NULL OR e.id = $5)
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.categoryId ?? null,
        filters.eventType ?? null,
        filters.eventId ?? null,
      ],
    );

    return {
      totalEvents: Number(row?.total ?? 0),
      draftEvents: Number(row?.draft ?? 0),
      publishedEvents: Number(row?.published ?? 0),
      completedEvents: Number(row?.completed ?? 0),
      cancelledEvents: Number(row?.cancelled ?? 0),
    };
  }

  async getTrends(
    filters: EventReportFilterDto,
  ): Promise<EventTrend[]> {
    const format = GROUP_BY_FORMAT(filters.groupBy ?? 'MONTH');
    const rows = await this.dataSource.query<{ period: string; total: string }[]>(
      `
      SELECT
        to_char(timezone('Asia/Phnom_Penh', e.event_start_at), ${format})
          AS period,
        COUNT(*)::int AS total
      FROM events e
      WHERE e.deleted_at IS NULL
        AND ${EVENT_DATE_BOUND}
        AND ($3::uuid IS NULL OR e.category_id = $3)
        AND ($4::text IS NULL OR e.event_type = $4)
        AND ($5::uuid IS NULL OR e.id = $5)
      GROUP BY period
      ORDER BY period
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.categoryId ?? null,
        filters.eventType ?? null,
        filters.eventId ?? null,
      ],
    );

    return rows.map((row) => ({
      period: row.period,
      totalEvents: Number(row.total ?? 0),
    }));
  }

  async getRegistrationOverview(
    filters: EventReportFilterDto,
  ): Promise<EventRegistrationOverview> {
    const [row] = await this.dataSource.query<{
      total: string;
      approved: string;
      pending: string;
      rejected: string;
      cancelled: string;
      waitlisted: string;
    }[]>(
      `
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE er.status = 'APPROVED')::int AS approved,
        COUNT(*) FILTER (WHERE er.status = 'PENDING')::int AS pending,
        COUNT(*) FILTER (WHERE er.status = 'REJECTED')::int AS rejected,
        COUNT(*) FILTER (WHERE er.status = 'CANCELLED')::int AS cancelled,
        COUNT(*) FILTER (WHERE er.status = 'WAITLISTED')::int AS waitlisted
      FROM event_registrations er
      WHERE er.deleted_at IS NULL
        AND ${REG_DATE_BOUND}
        AND ($3::uuid IS NULL OR er.event_id = $3)
        AND ($4::uuid IS NULL OR er.student_id = $4)
        AND ($5::uuid IS NULL OR er.trainer_id = $5)
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.eventId ?? null,
        filters.studentId ?? null,
        filters.trainerId ?? null,
      ],
    );

    return {
      totalRegistrations: Number(row?.total ?? 0),
      approvedRegistrations: Number(row?.approved ?? 0),
      pendingRegistrations: Number(row?.pending ?? 0),
      rejectedRegistrations: Number(row?.rejected ?? 0),
      cancelledRegistrations: Number(row?.cancelled ?? 0),
      waitlistedRegistrations: Number(row?.waitlisted ?? 0),
    };
  }

  async getRegistrationTrends(
    filters: EventReportFilterDto,
  ): Promise<EventRegistrationTrend[]> {
    const format = GROUP_BY_FORMAT(filters.groupBy ?? 'MONTH');
    const rows = await this.dataSource.query<{
      period: string;
      total: string;
      approved: string;
    }[]>(
      `
      SELECT
        to_char(timezone('Asia/Phnom_Penh', er.registered_at), ${format})
          AS period,
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE er.status = 'APPROVED')::int AS approved
      FROM event_registrations er
      WHERE er.deleted_at IS NULL
        AND ${REG_DATE_BOUND}
        AND ($3::uuid IS NULL OR er.event_id = $3)
        AND ($4::uuid IS NULL OR er.student_id = $4)
        AND ($5::uuid IS NULL OR er.trainer_id = $5)
      GROUP BY period
      ORDER BY period
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.eventId ?? null,
        filters.studentId ?? null,
        filters.trainerId ?? null,
      ],
    );

    return rows.map((row) => ({
      period: row.period,
      totalRegistrations: Number(row.total ?? 0),
      approvedRegistrations: Number(row.approved ?? 0),
    }));
  }

  async getCategoryDistribution(
    filters: EventReportFilterDto,
  ): Promise<EventCategoryDistribution[]> {
    const rows = await this.dataSource.query<{
      category_id: string;
      category_name: string;
      total_events: string;
      total_registrations: string;
    }[]>(
      `
      SELECT
        c.id AS category_id,
        c.name AS category_name,
        COUNT(DISTINCT e.id)::int AS total_events,
        COUNT(er.id)::int AS total_registrations
      FROM event_categories c
      LEFT JOIN events e ON e.category_id = c.id
        AND e.deleted_at IS NULL
        AND ${EVENT_DATE_BOUND.replace('e.', '')}
      LEFT JOIN event_registrations er
        ON er.event_id = e.id AND er.deleted_at IS NULL
      WHERE c.deleted_at IS NULL
        AND ($3::uuid IS NULL OR c.id = $3)
        AND ($4::text IS NULL OR e.event_type = $4)
      GROUP BY c.id, c.name
      ORDER BY total_events DESC
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.categoryId ?? null,
        filters.eventType ?? null,
      ],
    );

    return rows.map((row) => ({
      categoryId: row.category_id,
      categoryName: row.category_name,
      totalEvents: Number(row.total_events ?? 0),
      totalRegistrations: Number(row.total_registrations ?? 0),
    }));
  }

  async getTypeDistribution(
    filters: EventReportFilterDto,
  ): Promise<EventTypeDistribution[]> {
    const rows = await this.dataSource.query<{
      event_type: string;
      total_events: string;
    }[]>(
      `
      SELECT
        e.event_type AS event_type,
        COUNT(*)::int AS total_events
      FROM events e
      WHERE e.deleted_at IS NULL
        AND ${EVENT_DATE_BOUND}
        AND ($3::uuid IS NULL OR e.category_id = $3)
        AND ($4::text IS NULL OR e.event_type = $4)
        AND ($5::uuid IS NULL OR e.id = $5)
      GROUP BY e.event_type
      ORDER BY total_events DESC
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.categoryId ?? null,
        filters.eventType ?? null,
        filters.eventId ?? null,
      ],
    );

    return rows.map((row) => ({
      eventType: row.event_type,
      totalEvents: Number(row.total_events ?? 0),
    }));
  }

  async getPopular(
    filters: EventReportFilterDto,
  ): Promise<PopularEvent[]> {
    const limit = filters.limit ?? 10;
    const rows = await this.dataSource.query<{
      event_id: string;
      event_title: string;
      category_name: string;
      total_registrations: string;
      approved_registrations: string;
    }[]>(
      `
      SELECT
        e.id AS event_id,
        e.title AS event_title,
        c.name AS category_name,
        COUNT(er.id)::int AS total_registrations,
        COUNT(*) FILTER (WHERE er.status = 'APPROVED')::int AS approved_registrations
      FROM events e
      LEFT JOIN event_categories c ON c.id = e.category_id AND c.deleted_at IS NULL
      LEFT JOIN event_registrations er
        ON er.event_id = e.id AND er.deleted_at IS NULL
      WHERE e.deleted_at IS NULL
        AND ${EVENT_DATE_BOUND}
        AND ($3::uuid IS NULL OR e.category_id = $3)
        AND ($4::text IS NULL OR e.event_type = $4)
        AND ($5::uuid IS NULL OR e.id = $5)
      GROUP BY e.id, e.title, c.name
      ORDER BY total_registrations DESC
      LIMIT $6
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.categoryId ?? null,
        filters.eventType ?? null,
        filters.eventId ?? null,
        limit,
      ],
    );

    return rows.map((row) => ({
      eventId: row.event_id,
      eventTitle: row.event_title,
      categoryName: row.category_name,
      totalRegistrations: Number(row.total_registrations ?? 0),
      approvedRegistrations: Number(row.approved_registrations ?? 0),
    }));
  }

  async getCapacityUtilization(
    filters: EventReportFilterDto,
  ): Promise<EventCapacityUtilization[]> {
    const rows = await this.dataSource.query<{
      event_id: string;
      event_title: string;
      capacity: string;
      approved_registrations: string;
    }[]>(
      `
      SELECT
        e.id AS event_id,
        e.title AS event_title,
        e.capacity AS capacity,
        COUNT(*) FILTER (WHERE er.status = 'APPROVED')::int AS approved_registrations
      FROM events e
      LEFT JOIN event_registrations er
        ON er.event_id = e.id AND er.deleted_at IS NULL
      WHERE e.deleted_at IS NULL
        AND ${EVENT_DATE_BOUND}
        AND ($3::uuid IS NULL OR e.category_id = $3)
        AND ($4::text IS NULL OR e.event_type = $4)
        AND ($5::uuid IS NULL OR e.id = $5)
      GROUP BY e.id, e.title, e.capacity
      ORDER BY e.event_start_at DESC
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.categoryId ?? null,
        filters.eventType ?? null,
        filters.eventId ?? null,
      ],
    );

    return rows.map((row) => {
      const capacity = row.capacity !== null ? Number(row.capacity) : null;
      const approved = Number(row.approved_registrations ?? 0);
      return {
        eventId: row.event_id,
        eventTitle: row.event_title,
        capacity,
        approvedRegistrations: approved,
        utilizationPercentage:
          capacity && capacity > 0
            ? Math.round((approved / capacity) * 100)
            : null,
      };
    });
  }

  async getParticipantDistribution(
    filters: EventReportFilterDto,
  ): Promise<EventParticipantDistribution[]> {
    const rows = await this.dataSource.query<{
      participant_type: string;
      total_registrations: string;
      approved_registrations: string;
    }[]>(
      `
      SELECT
        er.participant_type AS participant_type,
        COUNT(*)::int AS total_registrations,
        COUNT(*) FILTER (WHERE er.status = 'APPROVED')::int AS approved_registrations
      FROM event_registrations er
      WHERE er.deleted_at IS NULL
        AND ${REG_DATE_BOUND}
        AND ($3::uuid IS NULL OR er.event_id = $3)
        AND ($4::uuid IS NULL OR er.student_id = $4)
        AND ($5::uuid IS NULL OR er.trainer_id = $5)
      GROUP BY er.participant_type
      ORDER BY total_registrations DESC
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.eventId ?? null,
        filters.studentId ?? null,
        filters.trainerId ?? null,
      ],
    );

    return rows.map((row) => ({
      participantType: row.participant_type,
      totalRegistrations: Number(row.total_registrations ?? 0),
      approvedRegistrations: Number(row.approved_registrations ?? 0),
    }));
  }

  async getPerformance(
    filters: EventReportFilterDto,
  ): Promise<EventPerformance> {
    const [eventRow] = await this.dataSource.query<{
      total_events: string;
    }[]>(
      `
      SELECT COUNT(*)::int AS total_events
      FROM events e
      WHERE e.deleted_at IS NULL
        AND ${EVENT_DATE_BOUND}
        AND ($3::uuid IS NULL OR e.category_id = $3)
        AND ($4::text IS NULL OR e.event_type = $4)
        AND ($5::uuid IS NULL OR e.id = $5)
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.categoryId ?? null,
        filters.eventType ?? null,
        filters.eventId ?? null,
      ],
    );

    const [regRow] = await this.dataSource.query<{
      total_regs: string;
      approved: string;
    }[]>(
      `
      SELECT
        COUNT(*)::int AS total_regs,
        COUNT(*) FILTER (WHERE er.status = 'APPROVED')::int AS approved
      FROM event_registrations er
      WHERE er.deleted_at IS NULL
        AND ${REG_DATE_BOUND}
        AND ($3::uuid IS NULL OR er.event_id = $3)
        AND ($4::uuid IS NULL OR er.student_id = $4)
        AND ($5::uuid IS NULL OR er.trainer_id = $5)
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.eventId ?? null,
        filters.studentId ?? null,
        filters.trainerId ?? null,
      ],
    );

    const totalEvents = Number(eventRow?.total_events ?? 0);
    const totalRegistrations = Number(regRow?.total_regs ?? 0);
    const approvedRegistrations = Number(regRow?.approved ?? 0);
    const averageRegistrationsPerEvent =
      totalEvents > 0 ? totalRegistrations / totalEvents : 0;
    const approvalRate =
      totalRegistrations > 0
        ? Math.round((approvedRegistrations / totalRegistrations) * 100)
        : null;

    return {
      totalEvents,
      totalRegistrations,
      averageRegistrationsPerEvent,
      approvalRate,
    };
  }

  async getGrowth(
    filters: EventReportFilterDto,
  ): Promise<EventGrowthReport> {
    const periods = this.getPeriods(filters);
    const [currentRow] = await this.dataSource.query<{ total: string }[]>(
      `
      SELECT COUNT(*)::int AS total
      FROM events e
      WHERE e.deleted_at IS NULL
        AND ($1::date IS NULL OR e.event_start_at >= $1::date)
        AND ($2::date IS NULL OR e.event_start_at < ($2::date + INTERVAL '1 day'))
        AND ($3::uuid IS NULL OR e.category_id = $3)
        AND ($4::text IS NULL OR e.event_type = $4)
    `,
      [
        periods.currentStart,
        periods.currentEnd,
        filters.categoryId ?? null,
        filters.eventType ?? null,
      ],
    );

    const [previousRow] = await this.dataSource.query<{ total: string }[]>(
      `
      SELECT COUNT(*)::int AS total
      FROM events e
      WHERE e.deleted_at IS NULL
        AND ($1::date IS NULL OR e.event_start_at >= $1::date)
        AND ($2::date IS NULL OR e.event_start_at < ($2::date + INTERVAL '1 day'))
        AND ($3::uuid IS NULL OR e.category_id = $3)
        AND ($4::text IS NULL OR e.event_type = $4)
    `,
      [
        periods.previousStart,
        periods.previousEnd,
        filters.categoryId ?? null,
        filters.eventType ?? null,
      ],
    );

    const currentPeriod = Number(currentRow?.total ?? 0);
    const previousPeriod = Number(previousRow?.total ?? 0);
    const growth = currentPeriod - previousPeriod;
    const growthPercentage =
      previousPeriod > 0 ? Math.round((growth / previousPeriod) * 100) : null;

    return {
      currentPeriod,
      previousPeriod,
      growthPercentage,
    };
  }

  private getPeriods(filters: EventReportFilterDto): {
    currentStart: string | null;
    currentEnd: string | null;
    previousStart: string | null;
    previousEnd: string | null;
  } {
    const currentStart = filters.startDate ?? null;
    const currentEnd = filters.endDate ?? null;
    let previousStart: string | null = null;
    let previousEnd: string | null = null;

    if (currentStart && currentEnd) {
      const start = new Date(currentStart);
      const end = new Date(currentEnd);
      const diffMs = end.getTime() - start.getTime();
      previousStart = new Date(start.getTime() - diffMs - 86400000)
        .toISOString()
        .slice(0, 10);
      previousEnd = new Date(start.getTime() - 86400000)
        .toISOString()
        .slice(0, 10);
    }

    return { currentStart, currentEnd, previousStart, previousEnd };
  }
}
