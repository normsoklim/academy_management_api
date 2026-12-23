import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import {
  StudentReportFilterDto,
  StudentGrowthFilterDto,
} from './dto/student-report-filter.dto.js';
import {
  StudentOverview,
  StudentRegistrationTrend,
  StudentStatusDistribution,
  StudentDepartmentDistribution,
  StudentAcademicYearDistribution,
  StudentGenderDistribution,
  StudentGrowthReport,
} from './interfaces/student-report.interface.js';

@Injectable()
export class StudentsReportService {
  constructor(private readonly dataSource: DataSource) {}

  async getOverview(
    filters: StudentReportFilterDto,
  ): Promise<StudentOverview> {
    const [row] = await this.dataSource.query<{
      total: string;
      active: string;
      inactive: string;
      new_this_period: string;
    }[]>(
      `
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE student_status = 'active')::int AS active,
        COUNT(*) FILTER (WHERE student_status = 'inactive')::int AS inactive,
        COUNT(*) FILTER (
          WHERE registered_at >= $1::date
            AND registered_at < ($2::date + INTERVAL '1 day')
        )::int AS new_this_period
      FROM vw_report_student_summary
      WHERE ($1::date IS NULL OR registered_at >= $1::date)
        AND ($2::date IS NULL OR registered_at < ($2::date + INTERVAL '1 day'))
    `,
      [filters.startDate ?? null, filters.endDate ?? null],
    );

    return {
      totalStudents: Number(row?.total ?? 0),
      activeStudents: Number(row?.active ?? 0),
      inactiveStudents: Number(row?.inactive ?? 0),
      newStudents: Number(row?.new_this_period ?? 0),
    };
  }

  async getRegistrationTrends(
    filters: StudentReportFilterDto,
  ): Promise<StudentRegistrationTrend[]> {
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
          timezone('Asia/Phnom_Penh', registered_at),
          ${format}
        ) AS period,
        COUNT(*)::int AS total
      FROM vw_report_student_summary
      WHERE ($1::date IS NULL OR registered_at >= $1::date)
        AND ($2::date IS NULL OR registered_at < ($2::date + INTERVAL '1 day'))
      GROUP BY period
      ORDER BY period
    `,
      [filters.startDate ?? null, filters.endDate ?? null],
    );

    return rows.map((row) => ({
      period: row.period,
      totalStudents: Number(row.total),
    }));
  }

  async getStatusDistribution(
    filters: StudentReportFilterDto,
  ): Promise<StudentStatusDistribution[]> {
    const rows = await this.dataSource.query<{ status: string; total: string }[]>(
      `
      SELECT
        student_status AS status,
        COUNT(*)::int AS total
      FROM vw_report_student_summary
      WHERE ($1::date IS NULL OR registered_at >= $1::date)
        AND ($2::date IS NULL OR registered_at < ($2::date + INTERVAL '1 day'))
      GROUP BY student_status
      ORDER BY total DESC
    `,
      [filters.startDate ?? null, filters.endDate ?? null],
    );

    return rows.map((row) => ({
      status: row.status,
      totalStudents: Number(row.total),
    }));
  }

  async getDepartmentDistribution(
    filters: StudentReportFilterDto,
  ): Promise<StudentDepartmentDistribution[]> {
    const rows = await this.dataSource.query<{
      department: string;
      total: string;
    }[]>(
      `
      SELECT
        COALESCE(organization, 'not_specified') AS department,
        COUNT(*)::int AS total
      FROM students
      WHERE deleted_at IS NULL
        AND ($1::date IS NULL OR created_at >= $1::date)
        AND ($2::date IS NULL OR created_at < ($2::date + INTERVAL '1 day'))
      GROUP BY organization
      ORDER BY total DESC
    `,
      [filters.startDate ?? null, filters.endDate ?? null],
    );

    return rows.map((row) => ({
      departmentId: null,
      departmentName: row.department,
      totalStudents: Number(row.total),
    }));
  }

  async getGenderDistribution(
    filters: StudentReportFilterDto,
  ): Promise<StudentGenderDistribution[]> {
    const rows = await this.dataSource.query<{ gender: string; total: string }[]>(
      `
      SELECT
        COALESCE(gender::text, 'not_specified') AS gender,
        COUNT(*)::int AS total
      FROM students
      WHERE deleted_at IS NULL
        AND ($1::date IS NULL OR created_at >= $1::date)
        AND ($2::date IS NULL OR created_at <= $2::date)
      GROUP BY gender
      ORDER BY total DESC
    `,
      [filters.startDate ?? null, filters.endDate ?? null],
    );

    return rows.map((row) => ({
      gender: row.gender,
      totalStudents: Number(row.total),
    }));
  }

  async getAcademicYearDistribution(
    filters: StudentReportFilterDto,
  ): Promise<StudentAcademicYearDistribution[]> {
    const rows = await this.dataSource.query<{
      year: string;
      total: string;
    }[]>(
      `
      SELECT
        to_char(timezone('Asia/Phnom_Penh', created_at), 'YYYY') AS year,
        COUNT(*)::int AS total
      FROM students
      WHERE deleted_at IS NULL
        AND ($1::date IS NULL OR created_at >= $1::date)
        AND ($2::date IS NULL OR created_at < ($2::date + INTERVAL '1 day'))
      GROUP BY year
      ORDER BY year
    `,
      [filters.startDate ?? null, filters.endDate ?? null],
    );

    return rows.map((row) => ({
      academicYear: row.year,
      totalStudents: Number(row.total),
    }));
  }

  async getGrowth(
    filters: StudentGrowthFilterDto,
  ): Promise<StudentGrowthReport> {
    const [currentRow] = await this.dataSource.query<{ total: string }[]>(
      `
      SELECT COUNT(*)::int AS total
      FROM students
      WHERE deleted_at IS NULL
        AND ($1::date IS NULL OR created_at >= $1::date)
        AND ($2::date IS NULL OR created_at < ($2::date + INTERVAL '1 day'))
    `,
      [
        filters.currentStartDate ?? null,
        filters.currentEndDate ?? null,
      ],
    );

    const [previousRow] = await this.dataSource.query<{ total: string }[]>(
      `
      SELECT COUNT(*)::int AS total
      FROM students
      WHERE deleted_at IS NULL
        AND ($1::date IS NULL OR created_at >= $1::date)
        AND ($2::date IS NULL OR created_at < ($2::date + INTERVAL '1 day'))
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
