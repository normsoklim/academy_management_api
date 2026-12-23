import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import {
  EnrollmentReportFilterDto,
  EnrollmentGrowthFilterDto,
} from './dto/enrollment-report-filter.dto.js';
import {
  EnrollmentOverview,
  EnrollmentTrend,
  EnrollmentDistribution,
  EnrollmentCompletionReport,
  EnrollmentCancellationReport,
  EnrollmentGrowthReport,
} from './interfaces/enrollment-report.interface.js';

@Injectable()
export class EnrollmentsReportService {
  constructor(private readonly dataSource: DataSource) {}

  async getOverview(
    filters: EnrollmentReportFilterDto,
  ): Promise<EnrollmentOverview> {
    const [row] = await this.dataSource.query<{
      total: string;
      active: string;
      completed: string;
      cancelled: string;
      pending: string;
    }[]>(
      `
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE enrollment_status = 'active')::int AS active,
        COUNT(*) FILTER (WHERE enrollment_status = 'completed')::int AS completed,
        COUNT(*) FILTER (WHERE enrollment_status = 'cancelled')::int AS cancelled,
        COUNT(*) FILTER (WHERE enrollment_status = 'pending')::int AS pending
      FROM vw_report_enrollment_summary
      WHERE ($1::date IS NULL OR enrolled_at >= $1::date)
        AND ($2::date IS NULL OR enrolled_at < ($2::date + INTERVAL '1 day'))
        AND ($3::uuid IS NULL OR course_id = $3)
        AND ($4::uuid IS NULL OR batch_id = $4)
        AND ($5::uuid IS NULL OR student_id = $5)
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.courseId ?? null,
        filters.batchId ?? null,
        filters.studentId ?? null,
      ],
    );

    return {
      totalEnrollments: Number(row?.total ?? 0),
      activeEnrollments: Number(row?.active ?? 0),
      completedEnrollments: Number(row?.completed ?? 0),
      cancelledEnrollments: Number(row?.cancelled ?? 0),
      pendingEnrollments: Number(row?.pending ?? 0),
    };
  }

  async getTrends(
    filters: EnrollmentReportFilterDto,
  ): Promise<EnrollmentTrend[]> {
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
          timezone('Asia/Phnom_Penh', enrolled_at),
          ${format}
        ) AS period,
        COUNT(*)::int AS total
      FROM vw_report_enrollment_summary
      WHERE ($1::date IS NULL OR enrolled_at >= $1::date)
        AND ($2::date IS NULL OR enrolled_at < ($2::date + INTERVAL '1 day'))
        AND ($3::uuid IS NULL OR course_id = $3)
        AND ($4::uuid IS NULL OR batch_id = $4)
        AND ($5::uuid IS NULL OR student_id = $5)
      GROUP BY period
      ORDER BY period
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.courseId ?? null,
        filters.batchId ?? null,
        filters.studentId ?? null,
      ],
    );

    return rows.map((row) => ({
      period: row.period,
      totalEnrollments: Number(row.total),
    }));
  }

  async getStatusDistribution(
    filters: EnrollmentReportFilterDto,
  ): Promise<{ status: string; totalEnrollments: number }[]> {
    const rows = await this.dataSource.query<{ status: string; total: string }[]>(
      `
      SELECT
        enrollment_status AS status,
        COUNT(*)::int AS total
      FROM vw_report_enrollment_summary
      WHERE ($1::date IS NULL OR enrolled_at >= $1::date)
        AND ($2::date IS NULL OR enrolled_at < ($2::date + INTERVAL '1 day'))
        AND ($3::uuid IS NULL OR course_id = $3)
        AND ($4::uuid IS NULL OR batch_id = $4)
        AND ($5::uuid IS NULL OR student_id = $5)
      GROUP BY enrollment_status
      ORDER BY total DESC
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.courseId ?? null,
        filters.batchId ?? null,
        filters.studentId ?? null,
      ],
    );

    return rows.map((row) => ({
      status: row.status,
      totalEnrollments: Number(row.total),
    }));
  }

  async getCourseDistribution(
    filters: EnrollmentReportFilterDto,
  ): Promise<EnrollmentDistribution[]> {
    const rows = await this.dataSource.query<{
      id: string;
      name: string;
      total: string;
    }[]>(
      `
      SELECT
        c.id AS id,
        c.title AS name,
        COUNT(e.id)::int AS total
      FROM enrollments e
      JOIN batches b ON b.id = e.batch_id AND b.deleted_at IS NULL
      JOIN courses c ON c.id = b.course_id AND c.deleted_at IS NULL
      WHERE e.deleted_at IS NULL
        AND ($1::date IS NULL OR e.enrolled_at >= $1::date)
        AND ($2::date IS NULL OR e.enrolled_at < ($2::date + INTERVAL '1 day'))
        AND ($3::uuid IS NULL OR c.id = $3)
        AND ($4::uuid IS NULL OR b.id = $4)
        AND ($5::uuid IS NULL OR e.student_id = $5)
      GROUP BY c.id, c.title
      ORDER BY total DESC
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.courseId ?? null,
        filters.batchId ?? null,
        filters.studentId ?? null,
      ],
    );

    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      totalEnrollments: Number(row.total),
    }));
  }

  async getBatchDistribution(
    filters: EnrollmentReportFilterDto,
  ): Promise<EnrollmentDistribution[]> {
    const rows = await this.dataSource.query<{
      id: string;
      name: string;
      total: string;
    }[]>(
      `
      SELECT
        b.id AS id,
        b.batch_code AS name,
        COUNT(e.id)::int AS total
      FROM enrollments e
      JOIN batches b ON b.id = e.batch_id AND b.deleted_at IS NULL
      WHERE e.deleted_at IS NULL
        AND ($1::date IS NULL OR e.enrolled_at >= $1::date)
        AND ($2::date IS NULL OR e.enrolled_at < ($2::date + INTERVAL '1 day'))
        AND ($3::uuid IS NULL OR b.course_id = $3)
        AND ($4::uuid IS NULL OR b.id = $4)
        AND ($5::uuid IS NULL OR e.student_id = $5)
      GROUP BY b.id, b.batch_code
      ORDER BY total DESC
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.courseId ?? null,
        filters.batchId ?? null,
        filters.studentId ?? null,
      ],
    );

    return rows.map((row) => ({
      id: row.id,
      name: row.name,
      totalEnrollments: Number(row.total),
    }));
  }

  async getCompletion(
    filters: EnrollmentReportFilterDto,
  ): Promise<EnrollmentCompletionReport> {
    const [row] = await this.dataSource.query<{
      total_eligible: string;
      completed: string;
      in_progress: string;
    }[]>(
      `
      SELECT
        COUNT(*) FILTER (WHERE enrollment_status <> 'cancelled')::int AS total_eligible,
        COUNT(*) FILTER (WHERE enrollment_status = 'completed')::int AS completed,
        COUNT(*) FILTER (
          WHERE enrollment_status IN ('active', 'confirmed', 'pending')
        )::int AS in_progress
      FROM vw_report_enrollment_summary
      WHERE ($1::date IS NULL OR enrolled_at >= $1::date)
        AND ($2::date IS NULL OR enrolled_at < ($2::date + INTERVAL '1 day'))
        AND ($3::uuid IS NULL OR course_id = $3)
        AND ($4::uuid IS NULL OR batch_id = $4)
        AND ($5::uuid IS NULL OR student_id = $5)
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.courseId ?? null,
        filters.batchId ?? null,
        filters.studentId ?? null,
      ],
    );

    const totalEligible = Number(row?.total_eligible ?? 0);
    const completed = Number(row?.completed ?? 0);
    const inProgress = Number(row?.in_progress ?? 0);
    const completionRate =
      totalEligible > 0 ? Math.round((completed / totalEligible) * 100) : 0;

    return {
      totalEligible,
      completed,
      inProgress,
      completionRate,
    };
  }

  async getCancellations(
    filters: EnrollmentReportFilterDto,
  ): Promise<EnrollmentCancellationReport> {
    const [row] = await this.dataSource.query<{
      total_cancelled: string;
      total_eligible: string;
    }[]>(
      `
      SELECT
        COUNT(*) FILTER (WHERE enrollment_status = 'cancelled')::int AS total_cancelled,
        COUNT(*) FILTER (WHERE enrollment_status <> 'cancelled')::int AS total_eligible
      FROM vw_report_enrollment_summary
      WHERE ($1::date IS NULL OR enrolled_at >= $1::date)
        AND ($2::date IS NULL OR enrolled_at < ($2::date + INTERVAL '1 day'))
        AND ($3::uuid IS NULL OR course_id = $3)
        AND ($4::uuid IS NULL OR batch_id = $4)
        AND ($5::uuid IS NULL OR student_id = $5)
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.courseId ?? null,
        filters.batchId ?? null,
        filters.studentId ?? null,
      ],
    );

    const totalCancelled = Number(row?.total_cancelled ?? 0);
    const totalEligible = Number(row?.total_eligible ?? 0);
    const cancellationRate =
      totalEligible > 0 ? Math.round((totalCancelled / totalEligible) * 100) : 0;

    return {
      totalCancelled,
      cancellationRate,
    };
  }

  async getGrowth(
    filters: EnrollmentGrowthFilterDto,
  ): Promise<EnrollmentGrowthReport> {
    const [currentRow] = await this.dataSource.query<{ total: string }[]>(
      `
      SELECT COUNT(*)::int AS total
      FROM vw_report_enrollment_summary
      WHERE ($1::date IS NULL OR enrolled_at >= $1::date)
        AND ($2::date IS NULL OR enrolled_at < ($2::date + INTERVAL '1 day'))
    `,
      [
        filters.currentStartDate ?? null,
        filters.currentEndDate ?? null,
      ],
    );

    const [previousRow] = await this.dataSource.query<{ total: string }[]>(
      `
      SELECT COUNT(*)::int AS total
      FROM vw_report_enrollment_summary
      WHERE ($1::date IS NULL OR enrolled_at >= $1::date)
        AND ($2::date IS NULL OR enrolled_at < ($2::date + INTERVAL '1 day'))
    `,
      [
        filters.previousStartDate ?? null,
        filters.previousEndDate ?? null,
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
      growth,
      growthPercentage,
    };
  }
}
