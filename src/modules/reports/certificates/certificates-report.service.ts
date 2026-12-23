import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import {
  CertificateReportFilterDto,
} from './dto/certificate-report-filter.dto.js';
import {
  CertificateOverview,
  CertificateTrend,
  CertificateStatusDistribution,
  CertificateCourseDistribution,
  CertificateBatchDistribution,
  CertificateRevocationReport,
  CertificateStudentDistribution,
  CertificateGrowthReport,
} from './interfaces/certificate-report.interface.js';

const DATE_BOUND = `
  ($1::date IS NULL OR issued_at >= $1::date)
  AND ($2::date IS NULL OR issued_at < ($2::date + INTERVAL '1 day'))
`;

@Injectable()
export class CertificatesReportService {
  constructor(private readonly dataSource: DataSource) {}

  async getOverview(
    filters: CertificateReportFilterDto,
  ): Promise<CertificateOverview> {
    const [row] = await this.dataSource.query<{
      total: string;
      issued: string;
      revoked: string;
      pending: string;
      distinct_students: string;
    }[]>(
      `
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE status = 'ISSUED')::int AS issued,
        COUNT(*) FILTER (WHERE status = 'REVOKED')::int AS revoked,
        COUNT(*) FILTER (WHERE status NOT IN ('ISSUED', 'REVOKED'))::int AS pending,
        COUNT(DISTINCT student_id)::int AS distinct_students
      FROM certificates
      WHERE deleted_at IS NULL
        AND ${DATE_BOUND}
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
      totalCertificates: Number(row?.total ?? 0),
      issuedCertificates: Number(row?.issued ?? 0),
      revokedCertificates: Number(row?.revoked ?? 0),
      pendingCertificates: Number(row?.pending ?? 0),
      distinctStudents: Number(row?.distinct_students ?? 0),
    };
  }

  async getTrends(
    filters: CertificateReportFilterDto,
  ): Promise<CertificateTrend[]> {
    const format =
      filters.groupBy === 'DAY'
        ? "'YYYY-MM-DD'"
        : filters.groupBy === 'WEEK'
          ? "'IYYY-IW'"
          : "'YYYY-MM'";

    const rows = await this.dataSource.query<{ period: string; total: string }[]>(
      `
      SELECT
        to_char(timezone('Asia/Phnom_Penh', issued_at), ${format}) AS period,
        COUNT(*)::int AS total
      FROM certificates
      WHERE deleted_at IS NULL
        AND status = 'ISSUED'
        AND issued_at IS NOT NULL
        AND ${DATE_BOUND}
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
      totalIssued: Number(row.total ?? 0),
    }));
  }

  async getStatusDistribution(
    filters: CertificateReportFilterDto,
  ): Promise<CertificateStatusDistribution[]> {
    const rows = await this.dataSource.query<{ status: string; total: string }[]>(
      `
      SELECT
        status,
        COUNT(*)::int AS total
      FROM certificates
      WHERE deleted_at IS NULL
        AND ${DATE_BOUND}
        AND ($3::uuid IS NULL OR course_id = $3)
        AND ($4::uuid IS NULL OR batch_id = $4)
        AND ($5::uuid IS NULL OR student_id = $5)
      GROUP BY status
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
      totalCertificates: Number(row.total ?? 0),
    }));
  }

  async getCourseDistribution(
    filters: CertificateReportFilterDto,
  ): Promise<CertificateCourseDistribution[]> {
    const rows = await this.dataSource.query<{
      course_id: string;
      course_name: string;
      total: string;
      distinct_students: string;
    }[]>(
      `
      SELECT
        c.id AS course_id,
        c.title AS course_name,
        COUNT(*)::int AS total,
        COUNT(DISTINCT cs.student_id)::int AS distinct_students
      FROM certificates cs
      JOIN courses c ON c.id = cs.course_id AND c.deleted_at IS NULL
      WHERE cs.deleted_at IS NULL
        AND ${DATE_BOUND}
        AND ($3::uuid IS NULL OR cs.course_id = $3)
        AND ($4::uuid IS NULL OR cs.batch_id = $4)
        AND ($5::uuid IS NULL OR cs.student_id = $5)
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
      courseId: row.course_id,
      courseName: row.course_name,
      totalCertificates: Number(row.total ?? 0),
      distinctStudents: Number(row.distinct_students ?? 0),
    }));
  }

  async getBatchDistribution(
    filters: CertificateReportFilterDto,
  ): Promise<CertificateBatchDistribution[]> {
    const rows = await this.dataSource.query<{
      batch_id: string;
      batch_name: string;
      total: string;
    }[]>(
      `
      SELECT
        b.id AS batch_id,
        b.batch_code AS batch_name,
        COUNT(*)::int AS total
      FROM certificates cs
      JOIN batches b ON b.id = cs.batch_id AND b.deleted_at IS NULL
      WHERE cs.deleted_at IS NULL
        AND ${DATE_BOUND}
        AND ($3::uuid IS NULL OR cs.course_id = $3)
        AND ($4::uuid IS NULL OR cs.batch_id = $4)
        AND ($5::uuid IS NULL OR cs.student_id = $5)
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
      batchId: row.batch_id,
      batchName: row.batch_name,
      totalCertificates: Number(row.total ?? 0),
    }));
  }

  async getRevocations(
    filters: CertificateReportFilterDto,
  ): Promise<CertificateRevocationReport> {
    const [row] = await this.dataSource.query<{ total: string }[]>(
      `
      SELECT COUNT(*)::int AS total
      FROM certificates
      WHERE deleted_at IS NULL
        AND status = 'REVOKED'
        AND revoked_at IS NOT NULL
        AND ($1::date IS NULL OR revoked_at >= $1::date)
        AND ($2::date IS NULL OR revoked_at < ($2::date + INTERVAL '1 day'))
    `,
      [filters.startDate ?? null, filters.endDate ?? null],
    );

    const trends = await this.dataSource.query<{ period: string; total: string }[]>(
      `
      SELECT
        to_char(timezone('Asia/Phnom_Penh', revoked_at), 'YYYY-MM') AS period,
        COUNT(*)::int AS total
      FROM certificates
      WHERE deleted_at IS NULL
        AND status = 'REVOKED'
        AND revoked_at IS NOT NULL
        AND ($1::date IS NULL OR revoked_at >= $1::date)
        AND ($2::date IS NULL OR revoked_at < ($2::date + INTERVAL '1 day'))
      GROUP BY period
      ORDER BY period
    `,
      [filters.startDate ?? null, filters.endDate ?? null],
    );

    return {
      totalRevoked: Number(row?.total ?? 0),
      revocationTrends: trends.map((t) => ({
        period: t.period,
        totalIssued: Number(t.total ?? 0),
      })),
    };
  }

  async getStudentDistribution(
    filters: CertificateReportFilterDto,
  ): Promise<CertificateStudentDistribution[]> {
    const rows = await this.dataSource.query<{
      student_id: string;
      student_name: string;
      total: string;
    }[]>(
      `
      SELECT
        s.id AS student_id,
        (s.first_name || ' ' || s.last_name) AS student_name,
        COUNT(*)::int AS total
      FROM certificates cs
      JOIN students s ON s.id = cs.student_id AND s.deleted_at IS NULL
      WHERE cs.deleted_at IS NULL
        AND ${DATE_BOUND}
        AND ($3::uuid IS NULL OR cs.course_id = $3)
        AND ($4::uuid IS NULL OR cs.batch_id = $4)
        AND ($5::uuid IS NULL OR cs.student_id = $5)
      GROUP BY s.id, s.first_name, s.last_name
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
      studentId: row.student_id,
      studentName: row.student_name,
      totalCertificates: Number(row.total ?? 0),
    }));
  }

  async getGrowth(
    filters: CertificateReportFilterDto,
  ): Promise<CertificateGrowthReport> {
    const periods = this.getPeriods(filters);
    const [currentRow] = await this.dataSource.query<{ total: string }[]>(
      `
      SELECT COUNT(*)::int AS total
      FROM certificates
      WHERE deleted_at IS NULL
        AND status = 'ISSUED'
        AND issued_at IS NOT NULL
        AND ($1::date IS NULL OR issued_at >= $1::date)
        AND ($2::date IS NULL OR issued_at < ($2::date + INTERVAL '1 day'))
    `,
      [periods.currentStart, periods.currentEnd],
    );

    const [previousRow] = await this.dataSource.query<{ total: string }[]>(
      `
      SELECT COUNT(*)::int AS total
      FROM certificates
      WHERE deleted_at IS NULL
        AND status = 'ISSUED'
        AND issued_at IS NOT NULL
        AND ($1::date IS NULL OR issued_at >= $1::date)
        AND ($2::date IS NULL OR issued_at < ($2::date + INTERVAL '1 day'))
    `,
      [periods.previousStart, periods.previousEnd],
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

  private getPeriods(filters: CertificateReportFilterDto): {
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
