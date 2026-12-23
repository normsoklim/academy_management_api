import {
  BadRequestException,
  Injectable,
} from '@nestjs/common';
import { DataSource } from 'typeorm';

import { ReportDateFilterDto } from '../common/dto/report-date-filter.dto.js';
import {
  DashboardOverview,
  StudentKpis,
  EnrollmentKpis,
  RevenueKpis,
  CourseKpis,
  MembershipKpis,
  CertificateKpis,
  LmsKpis,
  EventKpis,
  StaffTrainerKpis,
} from '../common/interfaces/dashboard.interface.js';

@Injectable()
export class DashboardService {
  constructor(private readonly dataSource: DataSource) {}

  async getOverview(
    filters: ReportDateFilterDto,
  ): Promise<DashboardOverview> {
    this.validateDateRange(filters);

    const [
      students,
      enrollments,
      revenue,
      courses,
      memberships,
      certificates,
      lms,
      events,
      staffTrainers,
    ] = await Promise.all([
      this.getStudentKpis(filters),
      this.getEnrollmentKpis(filters),
      this.getRevenueKpis(filters),
      this.getCourseKpis(filters),
      this.getMembershipKpis(filters),
      this.getCertificateKpis(filters),
      this.getLmsKpis(filters),
      this.getEventKpis(filters),
      this.getStaffTrainerKpis(filters),
    ]);

    return {
      students,
      enrollments,
      revenue,
      courses,
      memberships,
      certificates,
      lms,
      events,
      staffTrainers,
    };
  }

  async getStudentKpis(
    filters: ReportDateFilterDto,
  ): Promise<StudentKpis> {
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
        COUNT(*) FILTER (WHERE student_status <> 'active')::int AS inactive,
        COUNT(*) FILTER (
          WHERE registered_at >= $1::timestamptz
            AND registered_at <= ($2::timestamptz + interval '1 day')
        )::int AS new_this_period
      FROM vw_report_student_summary
    `,
      [filters.startDate ?? null, filters.endDate ?? null],
    );

    return {
      total: Number(row?.total ?? 0),
      active: Number(row?.active ?? 0),
      inactive: Number(row?.inactive ?? 0),
      new: Number(row?.new_this_period ?? 0),
    };
  }

  async getEnrollmentKpis(
    _filters: ReportDateFilterDto,
  ): Promise<EnrollmentKpis> {
    const [row] = await this.dataSource.query<{
      total: string;
      active: string;
      completed: string;
      cancelled: string;
    }[]>(
      `
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE enrollment_status = 'active')::int AS active,
        COUNT(*) FILTER (WHERE enrollment_status = 'completed')::int AS completed,
        COUNT(*) FILTER (WHERE enrollment_status = 'cancelled')::int AS cancelled
      FROM vw_report_enrollment_summary
    `,
    );

    return {
      total: Number(row?.total ?? 0),
      active: Number(row?.active ?? 0),
      completed: Number(row?.completed ?? 0),
      cancelled: Number(row?.cancelled ?? 0),
    };
  }

  async getRevenueKpis(
    _filters: ReportDateFilterDto,
  ): Promise<RevenueKpis> {
    const [revenueRow] = await this.dataSource.query<{
      gross: string;
      refunded: string;
      net: string;
    }[]>(
      `
      SELECT
        SUM(gross_amount)::numeric AS gross,
        SUM(refunded_amount)::numeric AS refunded,
        SUM(net_amount)::numeric AS net
      FROM vw_report_revenue_summary
    `,
    );

    const [outstandingRow] = await this.dataSource.query<{
      balance: string;
    }[]>(
      `
      SELECT COALESCE(SUM(total_amount), 0)::numeric AS balance
      FROM invoices
      WHERE deleted_at IS NULL
        AND status NOT IN ('draft', 'void')
    `,
    );

    return {
      grossRevenue: Number(revenueRow?.gross ?? 0),
      refundedAmount: Number(revenueRow?.refunded ?? 0),
      netRevenue: Number(revenueRow?.net ?? 0),
      outstandingBalance: Number(outstandingRow?.balance ?? 0),
      currency: 'USD',
    };
  }

  async getCourseKpis(
    _filters: ReportDateFilterDto,
  ): Promise<CourseKpis> {    const [row] = await this.dataSource.query<{
      total: string;
      active: string;
    }[]>(
      `
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE course_status = 'published')::int AS active
      FROM vw_report_course_summary
    `,
    );

    return {
      total: Number(row?.total ?? 0),
      active: Number(row?.active ?? 0),
      inactive: Number(row?.total ?? 0) - Number(row?.active ?? 0),
    };
  }

  async getMembershipKpis(
    _filters: ReportDateFilterDto,
  ): Promise<MembershipKpis> {
    const [row] = await this.dataSource.query<{
      total: string;
      active: string;
      expired: string;
    }[]>(
      `
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE membership_status = 'active')::int AS active,
        COUNT(*) FILTER (WHERE membership_status = 'expired')::int AS expired
      FROM vw_report_membership_summary
    `,
    );

    return {
      total: Number(row?.total ?? 0),
      active: Number(row?.active ?? 0),
      expired: Number(row?.expired ?? 0),
    };
  }

  async getCertificateKpis(
    _filters: ReportDateFilterDto,
  ): Promise<CertificateKpis> {
    const [row] = await this.dataSource.query<{
      issued: string;
      revoked: string;
    }[]>(
      `
      SELECT
        COUNT(*) FILTER (WHERE certificate_status = 'issued')::int AS issued,
        COUNT(*) FILTER (WHERE certificate_status = 'revoked')::int AS revoked
      FROM vw_report_certificate_summary
    `,
    );

    return {
      issued: Number(row?.issued ?? 0),
      revoked: Number(row?.revoked ?? 0),
    };
  }

  async getLmsKpis(
    _filters: ReportDateFilterDto,
  ): Promise<LmsKpis> {
    const [row] = await this.dataSource.query<{
      active_learners: string;
      completed_lessons: string;
      total_lessons: string;
    }[]>(
      `
      SELECT
        COUNT(DISTINCT student_id)::int AS active_learners,
        SUM(completed_lessons)::int AS completed_lessons,
        SUM(total_lessons)::int AS total_lessons
      FROM vw_report_lms_summary
    `,
    );

    const totalLessons = Number(row?.total_lessons ?? 0);
    const completedLessons = Number(row?.completed_lessons ?? 0);
    const completionRate = totalLessons > 0 ? (completedLessons / totalLessons) * 100 : 0;

    return {
      activeLearners: Number(row?.active_learners ?? 0),
      completionRate: Math.round(completionRate * 100) / 100,
    };
  }

  async getEventKpis(
    _filters: ReportDateFilterDto,
  ): Promise<EventKpis> {
    const [row] = await this.dataSource.query<{
      total: string;
      published: string;
      registrations: string;
      approved_registrations: string;
    }[]>(
      `
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE event_status = 'PUBLISHED')::int AS published,
        SUM(total_registrations)::int AS registrations,
        SUM(approved_registrations)::int AS approved_registrations
      FROM vw_report_event_summary
    `,
    );

    return {
      total: Number(row?.total ?? 0),
      published: Number(row?.published ?? 0),
      registrations: Number(row?.registrations ?? 0),
      approvedRegistrations: Number(row?.approved_registrations ?? 0),
    };
  }

  async getStaffTrainerKpis(
    _filters: ReportDateFilterDto,
  ): Promise<StaffTrainerKpis> {
    const [row] = await this.dataSource.query<{
      total: string;
      active: string;
    }[]>(
      `
      SELECT
        COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE employment_status = 'active')::int AS active
      FROM vw_report_staff_trainer_summary
    `,
    );

    return {
      total: Number(row?.total ?? 0),
      active: Number(row?.active ?? 0),
    };
  }

  private validateDateRange(filters: ReportDateFilterDto): void {
    if (!filters.startDate && !filters.endDate) {
      return;
    }

    const start = filters.startDate ? new Date(filters.startDate) : null;
    const end = filters.endDate ? new Date(filters.endDate) : null;

    if (start && end && start > end) {
      throw new BadRequestException(
        'startDate must not be after endDate.',
      );
    }
  }
}
