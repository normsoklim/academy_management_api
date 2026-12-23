import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import { StaffTrainerReportFilterDto } from './dto/staff-trainer-report-filter.dto.js';
import {
  WorkforceOverview,
  StaffOverview,
  TrainerOverview,
  DepartmentDistribution,
  EmploymentStatusDistribution,
  TrainerWorkload,
  TrainerActivity,
  WorkforceTrend,
  WorkforceGrowthReport,
} from './interfaces/staff-trainer-report.interface.js';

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
export class StaffTrainersReportService {
  constructor(private readonly dataSource: DataSource) {}

  async getOverview(
    _filters: StaffTrainerReportFilterDto,
  ): Promise<WorkforceOverview> {
    const [row] = await this.dataSource.query<{
      total_staff: string;
      active_staff: string;
      inactive_staff: string;
      total_trainers: string;
      active_trainers: string;
      inactive_trainers: string;
    }[]>(
      `
      SELECT
        (SELECT COUNT(*) FROM users u
          WHERE u.deleted_at IS NULL
            AND NOT EXISTS (
              SELECT 1 FROM trainers t WHERE t.user_id = u.id AND t.deleted_at IS NULL
            ))::int AS total_staff,
        (SELECT COUNT(*) FROM users u
          WHERE u.deleted_at IS NULL
            AND NOT EXISTS (
              SELECT 1 FROM trainers t WHERE t.user_id = u.id AND t.deleted_at IS NULL
            )
            AND u.status = 'active')::int AS active_staff,
        (SELECT COUNT(*) FROM users u
          WHERE u.deleted_at IS NULL
            AND NOT EXISTS (
              SELECT 1 FROM trainers t WHERE t.user_id = u.id AND t.deleted_at IS NULL
            )
            AND u.status <> 'active')::int AS inactive_staff,
        (SELECT COUNT(*) FROM trainers t WHERE t.deleted_at IS NULL)::int AS total_trainers,
        (SELECT COUNT(*) FROM trainers t WHERE t.deleted_at IS NULL AND t.status = 'active')::int AS active_trainers,
        (SELECT COUNT(*) FROM trainers t WHERE t.deleted_at IS NULL AND t.status <> 'active')::int AS inactive_trainers
    `,
    );

    return {
      totalStaff: Number(row?.total_staff ?? 0),
      activeStaff: Number(row?.active_staff ?? 0),
      inactiveStaff: Number(row?.inactive_staff ?? 0),
      totalTrainers: Number(row?.total_trainers ?? 0),
      activeTrainers: Number(row?.active_trainers ?? 0),
      inactiveTrainers: Number(row?.inactive_trainers ?? 0),
      totalWorkforce:
        Number(row?.total_staff ?? 0) + Number(row?.total_trainers ?? 0),
    };
  }

  async getStaffOverview(
    _filters: StaffTrainerReportFilterDto,
  ): Promise<StaffOverview> {
    const [row] = await this.dataSource.query<{
      total: string;
      active: string;
      inactive: string;
    }[]>(
      `
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE u.status = 'active')::int AS active,
        COUNT(*) FILTER (WHERE u.status <> 'active')::int AS inactive
      FROM users u
      WHERE u.deleted_at IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM trainers t
          WHERE t.user_id = u.id AND t.deleted_at IS NULL
        )
    `,
    );

    return {
      totalStaff: Number(row?.total ?? 0),
      activeStaff: Number(row?.active ?? 0),
      inactiveStaff: Number(row?.inactive ?? 0),
    };
  }

  async getTrainerOverview(
    _filters: StaffTrainerReportFilterDto,
  ): Promise<TrainerOverview> {
    const [row] = await this.dataSource.query<{
      total: string;
      active: string;
      inactive: string;
    }[]>(
      `
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE t.status = 'active')::int AS active,
        COUNT(*) FILTER (WHERE t.status <> 'active')::int AS inactive
      FROM trainers t
      WHERE t.deleted_at IS NULL
    `,
    );

    return {
      totalTrainers: Number(row?.total ?? 0),
      activeTrainers: Number(row?.active ?? 0),
      inactiveTrainers: Number(row?.inactive ?? 0),
    };
  }

  async getDepartmentDistribution(
    _filters: StaffTrainerReportFilterDto,
  ): Promise<DepartmentDistribution[]> {
    // No departments table exists in this codebase; return empty result.
    return [];
  }

  async getEmploymentStatus(
    _filters: StaffTrainerReportFilterDto,
  ): Promise<EmploymentStatusDistribution[]> {
    const staffRows = await this.dataSource.query<{
      employment_status: string;
      total_staff: string;
    }[]>(
      `
      SELECT
        u.status AS employment_status,
        COUNT(*)::int AS total_staff
      FROM users u
      WHERE u.deleted_at IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM trainers t
          WHERE t.user_id = u.id AND t.deleted_at IS NULL
        )
      GROUP BY u.status
    `,
    );

    const trainerRows = await this.dataSource.query<{
      employment_status: string;
      total_trainers: string;
    }[]>(
      `
      SELECT
        t.status AS employment_status,
        COUNT(*)::int AS total_trainers
      FROM trainers t
      WHERE t.deleted_at IS NULL
      GROUP BY t.status
    `,
    );

    const combined = new Map<string, { totalStaff: number; totalTrainers: number }>();
    for (const row of staffRows) {
      combined.set(row.employment_status, {
        totalStaff: Number(row.total_staff ?? 0),
        totalTrainers: 0,
      });
    }
    for (const row of trainerRows) {
      const existing = combined.get(row.employment_status);
      if (existing) {
        existing.totalTrainers = Number(row.total_trainers ?? 0);
      } else {
        combined.set(row.employment_status, {
          totalStaff: 0,
          totalTrainers: Number(row.total_trainers ?? 0),
        });
      }
    }

    return Array.from(combined.entries()).map(([employmentStatus, counts]) => ({
      employmentStatus,
      totalStaff: counts.totalStaff,
      totalTrainers: counts.totalTrainers,
    }));
  }

  async getTrainerWorkload(
    _filters: StaffTrainerReportFilterDto,
  ): Promise<TrainerWorkload[]> {
    const rows = await this.dataSource.query<{
      trainer_id: string;
      trainer_name: string;
      assigned_courses: string;
      assigned_batches: string;
    }[]>(
      `
      SELECT
        t.id AS trainer_id,
        (t.first_name || ' ' || t.last_name) AS trainer_name,
        COUNT(DISTINCT b.course_id)::int AS assigned_courses,
        COUNT(DISTINCT bt.batch_id)::int AS assigned_batches
      FROM trainers t
      LEFT JOIN batch_trainers bt
        ON bt.trainer_id = t.id
        AND bt.deleted_at IS NULL
      LEFT JOIN batches b
        ON b.id = bt.batch_id
        AND b.deleted_at IS NULL
      WHERE t.deleted_at IS NULL
        AND t.status = 'active'
      GROUP BY t.id, t.first_name, t.last_name
      ORDER BY assigned_courses DESC, assigned_batches DESC
    `,
    );

    return rows.map((row) => ({
      trainerId: row.trainer_id,
      trainerName: row.trainer_name,
      assignedCourses: Number(row.assigned_courses ?? 0),
      assignedBatches: Number(row.assigned_batches ?? 0),
      totalAssignments:
        Number(row.assigned_courses ?? 0) + Number(row.assigned_batches ?? 0),
    }));
  }

  async getTrainerActivity(
    filters: StaffTrainerReportFilterDto,
  ): Promise<TrainerActivity[]> {
    const startDate = filters.startDate ?? null;
    const endDate = filters.endDate ?? null;

    const rows = await this.dataSource.query<{
      trainer_id: string;
      trainer_name: string;
      completed_sessions: string;
      upcoming_sessions: string;
    }[]>(
      `
      SELECT
        t.id AS trainer_id,
        (t.first_name || ' ' || t.last_name) AS trainer_name,
        COUNT(*) FILTER (
          WHERE b.end_date IS NOT NULL AND b.end_date < $1::date
        )::int AS completed_sessions,
        COUNT(*) FILTER (
          WHERE b.start_date IS NOT NULL
            AND b.start_date >= $1::date
            AND ($2::date IS NULL OR b.start_date <= $2::date)
        )::int AS upcoming_sessions
      FROM trainers t
      JOIN batch_trainers bt
        ON bt.trainer_id = t.id
        AND bt.deleted_at IS NULL
      JOIN batches b
        ON b.id = bt.batch_id
        AND b.deleted_at IS NULL
      WHERE t.deleted_at IS NULL
        AND t.status = 'active'
        AND ($1::date IS NULL OR b.start_date IS NOT NULL)
        AND ($2::date IS NULL OR b.start_date <= $2::date)
      GROUP BY t.id, t.first_name, t.last_name
      ORDER BY completed_sessions DESC, upcoming_sessions DESC
    `,
      [startDate, endDate],
    );

    return rows.map((row) => ({
      trainerId: row.trainer_id,
      trainerName: row.trainer_name,
      completedSessions: Number(row.completed_sessions ?? 0),
      upcomingSessions: Number(row.upcoming_sessions ?? 0),
    }));
  }

  async getStaffTrends(
    filters: StaffTrainerReportFilterDto,
  ): Promise<WorkforceTrend[]> {
    const format = GROUP_BY_FORMAT(filters.groupBy ?? 'MONTH');
    const rows = await this.dataSource.query<{
      period: string;
      total_staff: string;
    }[]>(
      `
      SELECT
        to_char(timezone('Asia/Phnom_Penh', u.created_at), ${format}) AS period,
        COUNT(*)::int AS total_staff
      FROM users u
      WHERE u.deleted_at IS NULL
        AND NOT EXISTS (
          SELECT 1 FROM trainers t
          WHERE t.user_id = u.id AND t.deleted_at IS NULL
        )
        AND ($1::date IS NULL OR u.created_at >= $1::date)
        AND ($2::date IS NULL OR u.created_at < ($2::date + INTERVAL '1 day'))
      GROUP BY period
      ORDER BY period
    `,
      [filters.startDate ?? null, filters.endDate ?? null],
    );

    return rows.map((row) => ({
      period: row.period,
      totalStaff: Number(row.total_staff ?? 0),
      totalTrainers: 0,
    }));
  }

  async getTrainerTrends(
    filters: StaffTrainerReportFilterDto,
  ): Promise<WorkforceTrend[]> {
    const format = GROUP_BY_FORMAT(filters.groupBy ?? 'MONTH');
    const rows = await this.dataSource.query<{
      period: string;
      total_trainers: string;
    }[]>(
      `
      SELECT
        to_char(timezone('Asia/Phnom_Penh', t.created_at), ${format}) AS period,
        COUNT(*)::int AS total_trainers
      FROM trainers t
      WHERE t.deleted_at IS NULL
        AND ($1::date IS NULL OR t.created_at >= $1::date)
        AND ($2::date IS NULL OR t.created_at < ($2::date + INTERVAL '1 day'))
      GROUP BY period
      ORDER BY period
    `,
      [filters.startDate ?? null, filters.endDate ?? null],
    );

    return rows.map((row) => ({
      period: row.period,
      totalStaff: 0,
      totalTrainers: Number(row.total_trainers ?? 0),
    }));
  }

  async getGrowth(
    filters: StaffTrainerReportFilterDto,
  ): Promise<WorkforceGrowthReport> {
    const periods = this.getPeriods(filters);

    const [currentRow] = await this.dataSource.query<{ total: string }[]>(
      `
      SELECT (
        (SELECT COUNT(*) FROM users u
          WHERE u.deleted_at IS NULL
            AND NOT EXISTS (
              SELECT 1 FROM trainers t WHERE t.user_id = u.id AND t.deleted_at IS NULL
            )
            AND u.created_at >= $1::date
            AND u.created_at < ($2::date + INTERVAL '1 day'))
        +
        (SELECT COUNT(*) FROM trainers t
          WHERE t.deleted_at IS NULL
            AND t.created_at >= $3::date
            AND t.created_at < ($4::date + INTERVAL '1 day'))
      )::int AS total
    `,
      [
        periods.currentStart,
        periods.currentEnd,
        periods.currentStart,
        periods.currentEnd,
      ],
    );

    const [previousRow] = await this.dataSource.query<{ total: string }[]>(
      `
      SELECT (
        (SELECT COUNT(*) FROM users u
          WHERE u.deleted_at IS NULL
            AND NOT EXISTS (
              SELECT 1 FROM trainers t WHERE t.user_id = u.id AND t.deleted_at IS NULL
            )
            AND u.created_at >= $1::date
            AND u.created_at < ($2::date + INTERVAL '1 day'))
        +
        (SELECT COUNT(*) FROM trainers t
          WHERE t.deleted_at IS NULL
            AND t.created_at >= $3::date
            AND t.created_at < ($4::date + INTERVAL '1 day'))
      )::int AS total
    `,
      [
        periods.previousStart,
        periods.previousEnd,
        periods.previousStart,
        periods.previousEnd,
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

  private getPeriods(filters: StaffTrainerReportFilterDto): {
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
