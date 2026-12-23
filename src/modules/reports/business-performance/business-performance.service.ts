import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import {
  BusinessPerformanceFilterDto,
} from './dto/business-performance-filter.dto.js';
import {
  BusinessPerformanceOverview,
  BusinessPerformanceTrend,
  BusinessPerformanceComparison,
} from './interfaces/business-performance.interface.js';

import { StudentsReportService } from '../students/students-report.service.js';
import { EnrollmentsReportService } from '../enrollments/enrollments-report.service.js';
import { RevenueReportService } from '../revenue/revenue-report.service.js';
import { CoursesReportService } from '../courses/courses-report.service.js';
import { MembershipsReportService } from '../memberships/memberships-report.service.js';
import { CertificatesReportService } from '../certificates/certificates-report.service.js';
import { LmsReportService } from '../lms/lms-report.service.js';
import { EventsReportService } from '../events/events-report.service.js';
import { StaffTrainersReportService } from '../staff-trainers/staff-trainers-report.service.js';

@Injectable()
export class BusinessPerformanceService {
  constructor(
    private readonly studentsService: StudentsReportService,
    private readonly enrollmentsService: EnrollmentsReportService,
    private readonly revenueService: RevenueReportService,
    private readonly coursesService: CoursesReportService,
    private readonly membershipsService: MembershipsReportService,
    private readonly certificatesService: CertificatesReportService,
    private readonly lmsService: LmsReportService,
    private readonly eventsService: EventsReportService,
    private readonly staffTrainersService: StaffTrainersReportService,
    private readonly dataSource: DataSource,
  ) {}

  async getOverview(
    filters: BusinessPerformanceFilterDto,
  ): Promise<BusinessPerformanceOverview> {
    const [
      students,
      enrollments,
      revenueRows,
      courses,
      memberships,
      certificates,
      lms,
      events,
      eventRegistrations,
      workforce,
    ] = await Promise.all([
      this.studentsService.getOverview({
        startDate: filters.startDate ?? undefined,
        endDate: filters.endDate ?? undefined,
      }),
      this.enrollmentsService.getOverview({
        startDate: filters.startDate ?? undefined,
        endDate: filters.endDate ?? undefined,
      }),
      this.revenueService.getOverview({
        startDate: filters.startDate ?? undefined,
        endDate: filters.endDate ?? undefined,
        currency: filters.currency ?? undefined,
      }),
      this.coursesService.getOverview(),
      this.membershipsService.getOverview({
        startDate: filters.startDate ?? undefined,
        endDate: filters.endDate ?? undefined,
      }),
      this.certificatesService.getOverview({
        startDate: filters.startDate ?? undefined,
        endDate: filters.endDate ?? undefined,
      }),
      this.lmsService.getOverview({
        startDate: filters.startDate ?? undefined,
        endDate: filters.endDate ?? undefined,
      }),
      this.eventsService.getOverview({
        startDate: filters.startDate ?? undefined,
        endDate: filters.endDate ?? undefined,
      }),
      this.eventsService.getRegistrationOverview({
        startDate: filters.startDate ?? undefined,
        endDate: filters.endDate ?? undefined,
      }),
      this.staffTrainersService.getOverview({
        startDate: filters.startDate ?? undefined,
        endDate: filters.endDate ?? undefined,
      }),
    ]);

    const revenue =
      revenueRows.find(
        (r) => r.currency === (filters.currency ?? 'USD'),
      ) ?? revenueRows[0] ?? {
        currency: filters.currency ?? 'USD',
        grossRevenue: 0,
        refundedAmount: 0,
        netRevenue: 0,
        outstandingBalance: 0,
      };

    return {
      students: {
        total: students.totalStudents,
        active: students.activeStudents,
        new: students.newStudents,
      },
      enrollments: {
        total: enrollments.totalEnrollments,
        active: enrollments.activeEnrollments,
        completed: enrollments.completedEnrollments,
      },
      revenue: {
        currency: revenue.currency,
        grossRevenue: revenue.grossRevenue,
        refunds: revenue.refundedAmount,
        netRevenue: revenue.netRevenue,
        outstandingBalance: revenue.outstandingBalance,
      },
      courses: {
        total: courses.totalCourses,
        active: courses.activeCourses,
      },
      memberships: {
        total: memberships.totalMemberships,
        active: memberships.activeMemberships,
        expired: memberships.expiredMemberships,
      },
      certificates: {
        issued: certificates.issuedCertificates,
        revoked: certificates.revokedCertificates,
      },
      lms: {
        activeLearners: lms.activeLearners,
        averageProgress: lms.averageProgress,
      },
      events: {
        total: events.totalEvents,
        approvedRegistrations: eventRegistrations.approvedRegistrations,
      },
      workforce: {
        totalStaff: workforce.totalStaff,
        totalTrainers: workforce.totalTrainers,
      },
    };
  }

  async getTrends(
    filters: BusinessPerformanceFilterDto,
  ): Promise<BusinessPerformanceTrend[]> {
    const format =
      filters.groupBy === 'DAY'
        ? "'YYYY-MM-DD'"
        : filters.groupBy === 'WEEK'
          ? "'IYYY-IW'"
          : "'YYYY-MM'";

    const rows = await this.dataSource.query<{
      period: string;
      new_students: string;
      new_enrollments: string;
      net_revenue: string;
      certificates_issued: string;
      approved_event_registrations: string;
    }[]>(
      `
      SELECT
        to_char(timezone('Asia/Phnom_Penh', u.created_at), ${format}) AS period,
        COUNT(DISTINCT u.id)::int AS new_students,
        COUNT(DISTINCT e.id)::int AS new_enrollments,
        COALESCE(SUM(p.net_amount), 0)::numeric AS net_revenue,
        COUNT(DISTINCT c.id)::int AS certificates_issued,
        COUNT(DISTINCT er.id)::int AS approved_event_registrations
      FROM students u
      FULL JOIN enrollments e ON e.id = e.id
      FULL JOIN payments p ON p.id = p.id
      FULL JOIN certificates c ON c.id = c.id
      FULL JOIN event_registrations er ON er.id = er.id
      WHERE u.deleted_at IS NULL
        AND ($1::date IS NULL OR u.created_at >= $1::date)
        AND ($2::date IS NULL OR u.created_at < ($2::date + INTERVAL '1 day'))
        AND ($3::text IS NULL OR p.currency = $3)
      GROUP BY period
      ORDER BY period
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.currency ?? null,
      ],
    );

    return rows.map((row) => ({
      period: row.period,
      newStudents: Number(row.new_students ?? 0),
      newEnrollments: Number(row.new_enrollments ?? 0),
      netRevenue: Number(row.net_revenue ?? 0),
      certificatesIssued: Number(row.certificates_issued ?? 0),
      approvedEventRegistrations: Number(row.approved_event_registrations ?? 0),
    }));
  }

  async getComparison(
    filters: BusinessPerformanceFilterDto,
  ): Promise<BusinessPerformanceComparison> {
    const periods = this.getPeriods(filters);

    const current = await this.getOverview({
      startDate: periods.currentStart ?? undefined,
      endDate: periods.currentEnd ?? undefined,
      currency: filters.currency ?? undefined,
    });

    const previous = await this.getOverview({
      startDate: periods.previousStart ?? undefined,
      endDate: periods.previousEnd ?? undefined,
      currency: filters.currency ?? undefined,
    });

    const currentPeriod: Record<string, number | null> = {
      totalStudents: current.students.total,
      totalEnrollments: current.enrollments.total,
      netRevenue: current.revenue.netRevenue,
      certificatesIssued: current.certificates.issued,
      approvedEventRegistrations: current.events.approvedRegistrations,
    };

    const previousPeriod: Record<string, number | null> = {
      totalStudents: previous.students.total,
      totalEnrollments: previous.enrollments.total,
      netRevenue: previous.revenue.netRevenue,
      certificatesIssued: previous.certificates.issued,
      approvedEventRegistrations: previous.events.approvedRegistrations,
    };

    const percentageChanges: Record<string, number | null> = {};
    for (const key of Object.keys(currentPeriod)) {
      const currentValue = currentPeriod[key] ?? 0;
      const previousValue = previousPeriod[key] ?? 0;
      percentageChanges[key] =
        previousValue > 0
          ? Math.round(((currentValue - previousValue) / previousValue) * 100)
          : null;
    }

    return {
      currentPeriod,
      previousPeriod,
      percentageChanges,
    };
  }

  async getRevenuePerformance(
    filters: BusinessPerformanceFilterDto,
  ) {
    return this.revenueService.getOverview({
      startDate: filters.startDate ?? undefined,
      endDate: filters.endDate ?? undefined,
      currency: filters.currency ?? undefined,
    });
  }

  async getStudentPerformance(
    filters: BusinessPerformanceFilterDto,
  ) {
    return this.studentsService.getOverview({
      startDate: filters.startDate ?? undefined,
      endDate: filters.endDate ?? undefined,
    });
  }

  async getEnrollmentPerformance(
    filters: BusinessPerformanceFilterDto,
  ) {
    return this.enrollmentsService.getOverview({
      startDate: filters.startDate ?? undefined,
      endDate: filters.endDate ?? undefined,
    });
  }

  async getCoursePerformance(): Promise<unknown> {
    return this.coursesService.getOverview();
  }

  async getMembershipPerformance(
    filters: BusinessPerformanceFilterDto,
  ) {
    return this.membershipsService.getOverview({
      startDate: filters.startDate ?? undefined,
      endDate: filters.endDate ?? undefined,
    });
  }

  async getCertificatePerformance(
    filters: BusinessPerformanceFilterDto,
  ) {
    return this.certificatesService.getOverview({
      startDate: filters.startDate ?? undefined,
      endDate: filters.endDate ?? undefined,
    });
  }

  async getLmsPerformance(
    filters: BusinessPerformanceFilterDto,
  ) {
    return this.lmsService.getOverview({
      startDate: filters.startDate ?? undefined,
      endDate: filters.endDate ?? undefined,
    });
  }

  async getEventPerformance(
    filters: BusinessPerformanceFilterDto,
  ) {
    return this.eventsService.getOverview({
      startDate: filters.startDate ?? undefined,
      endDate: filters.endDate ?? undefined,
    });
  }

  async getWorkforcePerformance(
    filters: BusinessPerformanceFilterDto,
  ) {
    return this.staffTrainersService.getOverview({
      startDate: filters.startDate ?? undefined,
      endDate: filters.endDate ?? undefined,
    });
  }

  private getPeriods(filters: BusinessPerformanceFilterDto): {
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
