import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { CourseReportFilterDto } from './dto/course-report-filter.dto.js';
import {
  CourseOverview,
  CoursePopularity,
  CoursePerformance,
  CourseBatchPerformance,
  CourseRevenue,
  CourseGrowth,
  CourseComparison,
} from './interfaces/course-report.interface.js';

const DATE_BOUND = `
  ($1::date IS NULL OR enrolled_at >= $1::date)
  AND ($2::date IS NULL OR enrolled_at < ($2::date + INTERVAL '1 day'))
`;

@Injectable()
export class CoursesReportService {
  constructor(private readonly dataSource: DataSource) {}

  async getOverview(): Promise<CourseOverview> {
    const [row] = await this.dataSource.query<{
      total: string;
      active: string;
      inactive: string;
    }[]>(
      `
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE course_status = 'published')::int AS active,
        COUNT(*) FILTER (WHERE course_status <> 'published')::int AS inactive
      FROM vw_report_course_summary
    `,
    );

    return {
      totalCourses: Number(row?.total ?? 0),
      activeCourses: Number(row?.active ?? 0),
      inactiveCourses: Number(row?.inactive ?? 0),
    };
  }

  async getPopularity(
    filters: CourseReportFilterDto,
  ): Promise<CoursePopularity[]> {
    const limit = filters.limit ?? 10;
    const rows = await this.dataSource.query<{
      course_id: string;
      course_name: string;
      total: string;
      active: string;
      completed: string;
    }[]>(
      `
      SELECT
        c.id AS course_id,
        c.title AS course_name,
        COUNT(e.id)::int AS total,
        COUNT(*) FILTER (WHERE e.status = 'active')::int AS active,
        COUNT(*) FILTER (WHERE e.status = 'completed')::int AS completed
      FROM enrollments e
      JOIN batches b ON b.id = e.batch_id AND b.deleted_at IS NULL
      JOIN courses c ON c.id = b.course_id AND c.deleted_at IS NULL
      WHERE ${DATE_BOUND}
        AND ($3::uuid IS NULL OR c.id = $3)
        AND ($4::uuid IS NULL OR b.id = $4)
      GROUP BY c.id, c.title
      ORDER BY total DESC
      LIMIT $5
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.courseId ?? null,
        filters.batchId ?? null,
        limit,
      ],
    );

    return rows.map((row) => ({
      courseId: row.course_id,
      courseName: row.course_name,
      totalEnrollments: Number(row.total ?? 0),
      activeEnrollments: Number(row.active ?? 0),
      completedEnrollments: Number(row.completed ?? 0),
    }));
  }

  async getEnrollmentTrends(
    filters: CourseReportFilterDto,
  ): Promise<{ period: string; totalEnrollments: number }[]> {
    const format =
      filters.groupBy === 'DAY'
        ? "'YYYY-MM-DD'"
        : filters.groupBy === 'WEEK'
          ? "'IYYY-IW'"
          : "'YYYY-MM'";

    const rows = await this.dataSource.query<{ period: string; total: string }[]>(
      `
      SELECT
        to_char(
          timezone('Asia/Phnom_Penh', e.enrolled_at),
          ${format}
        ) AS period,
        COUNT(*)::int AS total
      FROM enrollments e
      JOIN batches b ON b.id = e.batch_id AND b.deleted_at IS NULL
      WHERE e.deleted_at IS NULL
        AND ${DATE_BOUND}
        AND ($3::uuid IS NULL OR b.course_id = $3)
        AND ($4::uuid IS NULL OR b.id = $4)
      GROUP BY period
      ORDER BY period
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.courseId ?? null,
        filters.batchId ?? null,
      ],
    );

    return rows.map((row) => ({
      period: row.period,
      totalEnrollments: Number(row.total ?? 0),
    }));
  }

  async getPerformance(
    filters: CourseReportFilterDto,
  ): Promise<CoursePerformance[]> {
    const rows = await this.dataSource.query<{
      course_id: string;
      course_name: string;
      total: string;
      active: string;
      completed: string;
      cancelled: string;
    }[]>(
      `
      SELECT
        c.id AS course_id,
        c.title AS course_name,
        COUNT(e.id)::int AS total,
        COUNT(*) FILTER (WHERE e.status = 'active')::int AS active,
        COUNT(*) FILTER (WHERE e.status = 'completed')::int AS completed,
        COUNT(*) FILTER (WHERE e.status = 'cancelled')::int AS cancelled
      FROM enrollments e
      JOIN batches b ON b.id = e.batch_id AND b.deleted_at IS NULL
      JOIN courses c ON c.id = b.course_id AND c.deleted_at IS NULL
      WHERE ${DATE_BOUND}
        AND ($3::uuid IS NULL OR c.id = $3)
        AND ($4::uuid IS NULL OR b.id = $4)
      GROUP BY c.id, c.title
      ORDER BY total DESC
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.courseId ?? null,
        filters.batchId ?? null,
      ],
    );

    return rows.map((row) => {
      const total = Number(row.total ?? 0);
      const completed = Number(row.completed ?? 0);
      const eligible =
        total - Number(row.cancelled ?? 0);
      const completionRate =
        eligible > 0 ? Math.round((completed / eligible) * 100) : null;

      return {
        courseId: row.course_id,
        courseName: row.course_name,
        totalEnrollments: total,
        activeEnrollments: Number(row.active ?? 0),
        completedEnrollments: completed,
        cancelledEnrollments: Number(row.cancelled ?? 0),
        completionRate,
      };
    });
  }

  async getCompletionRates(
    filters: CourseReportFilterDto,
  ): Promise<CoursePerformance[]> {
    return this.getPerformance(filters);
  }

  async getBatchPerformance(
    filters: CourseReportFilterDto,
  ): Promise<CourseBatchPerformance[]> {
    const rows = await this.dataSource.query<{
      batch_id: string;
      batch_name: string;
      total: string;
      completed: string;
    }[]>(
      `
      SELECT
        b.id AS batch_id,
        b.batch_code AS batch_name,
        COUNT(e.id)::int AS total,
        COUNT(*) FILTER (WHERE e.status = 'completed')::int AS completed
      FROM batches b
      JOIN enrollments e ON e.batch_id = b.id AND e.deleted_at IS NULL
      WHERE b.deleted_at IS NULL
        AND ${DATE_BOUND}
        AND ($3::uuid IS NULL OR b.course_id = $3)
        AND ($4::uuid IS NULL OR b.id = $4)
      GROUP BY b.id, b.batch_code
      ORDER BY total DESC
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.courseId ?? null,
        filters.batchId ?? null,
      ],
    );

    return rows.map((row) => {
      const total = Number(row.total ?? 0);
      const completed = Number(row.completed ?? 0);
      return {
        batchId: row.batch_id,
        batchName: row.batch_name,
        totalEnrollments: total,
        completedEnrollments: completed,
        completionRate: total > 0 ? Math.round((completed / total) * 100) : 0,
      };
    });
  }

  async getRevenue(
    filters: CourseReportFilterDto,
  ): Promise<CourseRevenue[]> {
    const rows = await this.dataSource.query<{
      course_id: string;
      course_name: string;
      currency: string;
      gross: string;
      refunded: string;
      net: string;
    }[]>(
      `
      SELECT
        c.id AS course_id,
        c.title AS course_name,
        p.currency AS currency,
        COALESCE(SUM(p.gross_amount), 0)::numeric AS gross,
        COALESCE(SUM(p.refunded_amount), 0)::numeric AS refunded,
        COALESCE(SUM(p.net_amount), 0)::numeric AS net
      FROM vw_report_revenue_summary p
      JOIN enrollments e ON e.id = p.enrollment_id AND e.deleted_at IS NULL
      JOIN batches b ON b.id = e.batch_id AND b.deleted_at IS NULL
      JOIN courses c ON c.id = b.course_id AND c.deleted_at IS NULL
      WHERE p.payment_status = 'succeeded'
        AND ($1::date IS NULL OR p.paid_at >= $1::date)
        AND ($2::date IS NULL OR p.paid_at < ($2::date + INTERVAL '1 day'))
        AND ($3::uuid IS NULL OR c.id = $3)
        AND ($4::uuid IS NULL OR b.id = $4)
      GROUP BY c.id, c.title, p.currency
      ORDER BY net DESC
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.courseId ?? null,
        filters.batchId ?? null,
      ],
    );

    return rows.map((row) => ({
      courseId: row.course_id,
      courseName: row.course_name,
      currency: row.currency,
      grossRevenue: Number(row.gross ?? 0),
      refundedAmount: Number(row.refunded ?? 0),
      netRevenue: Number(row.net ?? 0),
    }));
  }

  async getComparison(
    courseIds: string[],
  ): Promise<CourseComparison[]> {
    if (!courseIds || courseIds.length === 0) {
      return [];
    }

    const rows = await this.dataSource.query<{
      course_id: string;
      course_name: string;
      total: string;
      active: string;
      completed: string;
      cancelled: string;
      net: string;
    }[]>(
      `
      SELECT
        c.id AS course_id,
        c.title AS course_name,
        COUNT(e.id)::int AS total,
        COUNT(*) FILTER (WHERE e.status = 'active')::int AS active,
        COUNT(*) FILTER (WHERE e.status = 'completed')::int AS completed,
        COUNT(*) FILTER (WHERE e.status = 'cancelled')::int AS cancelled,
        COALESCE(SUM(p.net_amount), 0)::numeric AS net
      FROM enrollments e
      JOIN batches b ON b.id = e.batch_id AND b.deleted_at IS NULL
      JOIN courses c ON c.id = b.course_id AND c.deleted_at IS NULL
      LEFT JOIN vw_report_revenue_summary p ON p.enrollment_id = e.id
        AND p.payment_status = 'succeeded' AND p.deleted_at IS NULL
      WHERE c.deleted_at IS NULL
        AND c.id = ANY($${courseIds.length + 1}::uuid[])
      GROUP BY c.id, c.title
      ORDER BY total DESC
    `,
      [courseIds],
    );

    return rows.map((row) => {
      const total = Number(row.total ?? 0);
      const completed = Number(row.completed ?? 0);
      const cancelled = Number(row.cancelled ?? 0);
      const eligible = total - cancelled;
      const completionRate =
        eligible > 0 ? Math.round((completed / eligible) * 100) : null;
      const cancellationRate =
        eligible > 0 ? Math.round((cancelled / eligible) * 100) : null;

      return {
        courseId: row.course_id,
        courseName: row.course_name,
        totalEnrollments: total,
        activeEnrollments: Number(row.active ?? 0),
        completedEnrollments: completed,
        cancelledEnrollments: cancelled,
        completionRate,
        cancellationRate,
        netRevenue: Number(row.net ?? 0),
      };
    });
  }

  async getGrowth(
    filters: CourseReportFilterDto,
  ): Promise<CourseGrowth[]> {
    const periods = this.getPeriods(filters);
    const currentRows = await this.dataSource.query<{
      course_id: string;
      course_name: string;
      total: string;
    }[]>(
      `
      SELECT
        c.id AS course_id,
        c.title AS course_name,
        COUNT(e.id)::int AS total
      FROM courses c
      JOIN batches b ON b.id = e.batch_id AND b.deleted_at IS NULL
      JOIN enrollments e ON e.batch_id = b.id AND e.deleted_at IS NULL
      WHERE c.deleted_at IS NULL
        AND ($1::date IS NULL OR e.enrolled_at >= $1::date)
        AND ($2::date IS NULL OR e.enrolled_at < ($2::date + INTERVAL '1 day'))
        AND ($3::uuid IS NULL OR c.id = $3)
        AND ($4::uuid IS NULL OR b.id = $4)
      GROUP BY c.id, c.title
    `,
      [
        periods.currentStart,
        periods.currentEnd,
        filters.courseId ?? null,
        filters.batchId ?? null,
      ],
    );

    const previousRows = await this.dataSource.query<{
      course_id: string;
      total: string;
    }[]>(
      `
      SELECT
        c.id AS course_id,
        COUNT(e.id)::int AS total
      FROM courses c
      JOIN batches b ON b.id = e.batch_id AND b.deleted_at IS NULL
      JOIN enrollments e ON e.batch_id = b.id AND e.deleted_at IS NULL
      WHERE c.deleted_at IS NULL
        AND ($1::date IS NULL OR e.enrolled_at >= $1::date)
        AND ($2::date IS NULL OR e.enrolled_at < ($2::date + INTERVAL '1 day'))
        AND ($3::uuid IS NULL OR c.id = $3)
        AND ($4::uuid IS NULL OR b.id = $4)
      GROUP BY c.id
    `,
      [
        periods.previousStart,
        periods.previousEnd,
        filters.courseId ?? null,
        filters.batchId ?? null,
      ],
    );

    const previousMap = new Map(
      previousRows.map((r) => [r.course_id, Number(r.total ?? 0)]),
    );

    return currentRows.map((row) => {
      const currentPeriod = Number(row.total ?? 0);
      const previousPeriod = previousMap.get(row.course_id) ?? 0;
      const growth = currentPeriod - previousPeriod;
      const growthPercentage =
        previousPeriod > 0
          ? Math.round((growth / previousPeriod) * 100)
          : null;

      return {
        courseId: row.course_id,
        courseName: row.course_name,
        currentPeriod,
        previousPeriod,
        growth,
        growthPercentage,
      };
    });
  }

  private getPeriods(filters: CourseReportFilterDto): {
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
