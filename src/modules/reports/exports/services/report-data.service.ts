import {
  Injectable,
  BadRequestException,
} from '@nestjs/common';

import {
  ReportExportKey,
} from '../dto/create-report-export.dto.js';
import { ReportExportData } from '../interfaces/report-export.interface.js';

import { StudentsReportService } from '../../students/students-report.service.js';
import { EnrollmentsReportService } from '../../enrollments/enrollments-report.service.js';
import { RevenueReportService } from '../../revenue/revenue-report.service.js';
import { CoursesReportService } from '../../courses/courses-report.service.js';
import { MembershipsReportService } from '../../memberships/memberships-report.service.js';
import { CertificatesReportService } from '../../certificates/certificates-report.service.js';
import { LmsReportService } from '../../lms/lms-report.service.js';
import { EventsReportService } from '../../events/events-report.service.js';
import { StaffTrainersReportService } from '../../staff-trainers/staff-trainers-report.service.js';
import { BusinessPerformanceService } from '../../business-performance/business-performance.service.js';

@Injectable()
export class ReportDataService {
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
    private readonly businessPerformanceService: BusinessPerformanceService,
  ) {}

  async getReportData(
    reportKey: ReportExportKey,
    filters: Record<string, unknown>,
  ): Promise<ReportExportData> {
    switch (reportKey) {
      case ReportExportKey.DASHBOARD:
        return this.getDashboardReport(filters);
      case ReportExportKey.STUDENTS:
        return this.getStudentReport(filters);
      case ReportExportKey.ENROLLMENTS:
        return this.getEnrollmentReport(filters);
      case ReportExportKey.REVENUE:
        return this.getRevenueReport(filters);
      case ReportExportKey.COURSES:
        return this.getCourseReport(filters);
      case ReportExportKey.MEMBERSHIPS:
        return this.getMembershipReport(filters);
      case ReportExportKey.CERTIFICATES:
        return this.getCertificateReport(filters);
      case ReportExportKey.LMS:
        return this.getLmsReport(filters);
      case ReportExportKey.EVENTS:
        return this.getEventReport(filters);
      case ReportExportKey.STAFF_TRAINERS:
        return this.getStaffTrainerReport(filters);
      case ReportExportKey.BUSINESS_PERFORMANCE:
        return this.getBusinessPerformanceReport(filters);
      default:
        throw new BadRequestException(
          `Unsupported report export: ${reportKey}`,
        );
    }
  }

  private async getDashboardReport(
    filters: Record<string, unknown>,
  ): Promise<ReportExportData> {
    const data = await this.businessPerformanceService.getOverview(filters);
    return {
      title: 'A&A Academy – Business Performance Report',
      reportKey: ReportExportKey.DASHBOARD,
      generatedAt: new Date(),
      filters,
      columns: [
        { header: 'Category', key: 'category', width: 25 },
        { header: 'Metric', key: 'metric', width: 25 },
        { header: 'Value', key: 'value', width: 20 },
      ],
      rows: [
        { category: 'Students', metric: 'Total', value: data.students.total },
        {
          category: 'Students',
          metric: 'Active',
          value: data.students.active,
        },
        { category: 'Students', metric: 'New', value: data.students.new },
        {
          category: 'Enrollments',
          metric: 'Total',
          value: data.enrollments.total,
        },
        {
          category: 'Enrollments',
          metric: 'Active',
          value: data.enrollments.active,
        },
        {
          category: 'Enrollments',
          metric: 'Completed',
          value: data.enrollments.completed,
        },
        {
          category: 'Revenue',
          metric: 'Gross',
          value: data.revenue.grossRevenue,
        },
        {
          category: 'Revenue',
          metric: 'Refunds',
          value: data.revenue.refunds,
        },
        {
          category: 'Revenue',
          metric: 'Net',
          value: data.revenue.netRevenue,
        },
        {
          category: 'Revenue',
          metric: 'Outstanding Balance',
          value: data.revenue.outstandingBalance,
        },
        {
          category: 'Courses',
          metric: 'Total',
          value: data.courses.total,
        },
        {
          category: 'Courses',
          metric: 'Active',
          value: data.courses.active,
        },
        {
          category: 'Memberships',
          metric: 'Total',
          value: data.memberships.total,
        },
        {
          category: 'Memberships',
          metric: 'Active',
          value: data.memberships.active,
        },
        {
          category: 'Memberships',
          metric: 'Expired',
          value: data.memberships.expired,
        },
        {
          category: 'Certificates',
          metric: 'Issued',
          value: data.certificates.issued,
        },
        {
          category: 'Certificates',
          metric: 'Revoked',
          value: data.certificates.revoked,
        },
        {
          category: 'LMS',
          metric: 'Active Learners',
          value: data.lms.activeLearners,
        },
        {
          category: 'LMS',
          metric: 'Avg Progress (%)',
          value: data.lms.averageProgress,
        },
        {
          category: 'Events',
          metric: 'Total',
          value: data.events.total,
        },
        {
          category: 'Events',
          metric: 'Approved Registrations',
          value: data.events.approvedRegistrations,
        },
        {
          category: 'Workforce',
          metric: 'Total Staff',
          value: data.workforce.totalStaff,
        },
        {
          category: 'Workforce',
          metric: 'Total Trainers',
          value: data.workforce.totalTrainers,
        },
      ],
    };
  }

  private async getStudentReport(
    filters: Record<string, unknown>,
  ): Promise<ReportExportData> {
    const data = await this.studentsService.getOverview(filters);
    return {
      title: 'A&A Academy – Student Analytics Report',
      reportKey: ReportExportKey.STUDENTS,
      generatedAt: new Date(),
      filters,
      columns: [
        { header: 'Metric', key: 'metric', width: 25 },
        { header: 'Value', key: 'value', width: 20 },
      ],
      rows: [
        { metric: 'Total Students', value: data.totalStudents },
        { metric: 'Active Students', value: data.activeStudents },
        { metric: 'Inactive Students', value: data.inactiveStudents },
        { metric: 'New Students', value: data.newStudents },
      ],
    };
  }

  private async getEnrollmentReport(
    filters: Record<string, unknown>,
  ): Promise<ReportExportData> {
    const data = await this.enrollmentsService.getOverview(filters);
    return {
      title: 'A&A Academy – Enrollment Analytics Report',
      reportKey: ReportExportKey.ENROLLMENTS,
      generatedAt: new Date(),
      filters,
      columns: [
        { header: 'Metric', key: 'metric', width: 25 },
        { header: 'Value', key: 'value', width: 20 },
      ],
      rows: [
        { metric: 'Total Enrollments', value: data.totalEnrollments },
        { metric: 'Active Enrollments', value: data.activeEnrollments },
        {
          metric: 'Completed Enrollments',
          value: data.completedEnrollments,
        },
        { metric: 'Cancelled Enrollments', value: data.cancelledEnrollments },
        { metric: 'Pending Enrollments', value: data.pendingEnrollments },
      ],
    };
  }

  private async getRevenueReport(
    filters: Record<string, unknown>,
  ): Promise<ReportExportData> {
    const data = await this.revenueService.getOverview(filters);
    const rows = data.map((r: { currency: string; grossRevenue: number; refundedAmount: number; netRevenue: number; outstandingBalance: number }) => ({
      currency: r.currency,
      grossRevenue: r.grossRevenue,
      refunds: r.refundedAmount,
      netRevenue: r.netRevenue,
      outstandingBalance: r.outstandingBalance,
    }));
    return {
      title: 'A&A Academy – Revenue Analytics Report',
      reportKey: ReportExportKey.REVENUE,
      generatedAt: new Date(),
      filters,
      columns: [
        { header: 'Currency', key: 'currency', width: 15 },
        { header: 'Gross Revenue', key: 'grossRevenue', width: 20 },
        { header: 'Refunds', key: 'refunds', width: 20 },
        { header: 'Net Revenue', key: 'netRevenue', width: 20 },
        { header: 'Outstanding Balance', key: 'outstandingBalance', width: 25 },
      ],
      rows,
    };
  }

  private async getCourseReport(
    filters: Record<string, unknown>,
  ): Promise<ReportExportData> {
    const data = await this.coursesService.getOverview();
    return {
      title: 'A&A Academy – Course Analytics Report',
      reportKey: ReportExportKey.COURSES,
      generatedAt: new Date(),
      filters,
      columns: [
        { header: 'Metric', key: 'metric', width: 25 },
        { header: 'Value', key: 'value', width: 20 },
      ],
      rows: [
        { metric: 'Total Courses', value: data.totalCourses },
        { metric: 'Active Courses', value: data.activeCourses },
        { metric: 'Inactive Courses', value: data.totalCourses - data.activeCourses },
      ],
    };
  }

  private async getMembershipReport(
    filters: Record<string, unknown>,
  ): Promise<ReportExportData> {
    const data = await this.membershipsService.getOverview(filters);
    return {
      title: 'A&A Academy – Membership Analytics Report',
      reportKey: ReportExportKey.MEMBERSHIPS,
      generatedAt: new Date(),
      filters,
      columns: [
        { header: 'Metric', key: 'metric', width: 25 },
        { header: 'Value', key: 'value', width: 20 },
      ],
      rows: [
        { metric: 'Total Memberships', value: data.totalMemberships },
        { metric: 'Active Memberships', value: data.activeMemberships },
        { metric: 'Expired Memberships', value: data.expiredMemberships },
        { metric: 'Pending Memberships', value: data.pendingMemberships },
        { metric: 'Cancelled Memberships', value: data.cancelledMemberships },
        { metric: 'Distinct Members', value: data.distinctMembers },
      ],
    };
  }

  private async getCertificateReport(
    filters: Record<string, unknown>,
  ): Promise<ReportExportData> {
    const data = await this.certificatesService.getOverview(filters);
    return {
      title: 'A&A Academy – Certificate Analytics Report',
      reportKey: ReportExportKey.CERTIFICATES,
      generatedAt: new Date(),
      filters,
      columns: [
        { header: 'Metric', key: 'metric', width: 25 },
        { header: 'Value', key: 'value', width: 20 },
      ],
      rows: [
        { metric: 'Total Certificates', value: data.totalCertificates },
        { metric: 'Issued Certificates', value: data.issuedCertificates },
        { metric: 'Revoked Certificates', value: data.revokedCertificates },
        { metric: 'Pending Certificates', value: data.pendingCertificates },
        { metric: 'Distinct Students', value: data.distinctStudents },
      ],
    };
  }

  private async getLmsReport(
    filters: Record<string, unknown>,
  ): Promise<ReportExportData> {
    const data = await this.lmsService.getOverview(filters);
    return {
      title: 'A&A Academy – LMS Analytics Report',
      reportKey: ReportExportKey.LMS,
      generatedAt: new Date(),
      filters,
      columns: [
        { header: 'Metric', key: 'metric', width: 25 },
        { header: 'Value', key: 'value', width: 20 },
      ],
      rows: [
        { metric: 'Total Learners', value: data.totalLearners },
        { metric: 'Active Learners', value: data.activeLearners },
        { metric: 'Total Learning Modules', value: data.totalLearningModules },
        { metric: 'Total Lessons', value: data.totalLessons },
        { metric: 'Completed Lessons', value: data.completedLessons },
        { metric: 'In Progress Lessons', value: data.inProgressLessons },
        { metric: 'Average Progress (%)', value: data.averageProgress },
      ],
    };
  }

  private async getEventReport(
    filters: Record<string, unknown>,
  ): Promise<ReportExportData> {
    const data = await this.eventsService.getOverview(filters);
    const regData = await this.eventsService.getRegistrationOverview(filters);
    return {
      title: 'A&A Academy – Events Analytics Report',
      reportKey: ReportExportKey.EVENTS,
      generatedAt: new Date(),
      filters,
      columns: [
        { header: 'Metric', key: 'metric', width: 30 },
        { header: 'Value', key: 'value', width: 20 },
      ],
      rows: [
        { metric: 'Total Events', value: data.totalEvents },
        { metric: 'Draft Events', value: data.draftEvents },
        { metric: 'Published Events', value: data.publishedEvents },
        { metric: 'Completed Events', value: data.completedEvents },
        { metric: 'Cancelled Events', value: data.cancelledEvents },
        { metric: 'Total Registrations', value: regData.totalRegistrations },
        {
          metric: 'Approved Registrations',
          value: regData.approvedRegistrations,
        },
        { metric: 'Pending Registrations', value: regData.pendingRegistrations },
        { metric: 'Rejected Registrations', value: regData.rejectedRegistrations },
        {
          metric: 'Cancelled Registrations',
          value: regData.cancelledRegistrations,
        },
        {
          metric: 'Waitlisted Registrations',
          value: regData.waitlistedRegistrations,
        },
      ],
    };
  }

  private async getStaffTrainerReport(
    filters: Record<string, unknown>,
  ): Promise<ReportExportData> {
    const data = await this.staffTrainersService.getOverview(filters);
    return {
      title: 'A&A Academy – Staff & Trainer Analytics Report',
      reportKey: ReportExportKey.STAFF_TRAINERS,
      generatedAt: new Date(),
      filters,
      columns: [
        { header: 'Metric', key: 'metric', width: 25 },
        { header: 'Value', key: 'value', width: 20 },
      ],
      rows: [
        { metric: 'Total Staff', value: data.totalStaff },
        { metric: 'Active Staff', value: data.activeStaff },
        { metric: 'Inactive Staff', value: data.inactiveStaff },
        { metric: 'Total Trainers', value: data.totalTrainers },
        { metric: 'Active Trainers', value: data.activeTrainers },
        { metric: 'Inactive Trainers', value: data.inactiveTrainers },
        { metric: 'Total Workforce', value: data.totalWorkforce },
      ],
    };
  }

  private async getBusinessPerformanceReport(
    filters: Record<string, unknown>,
  ): Promise<ReportExportData> {
    const data = await this.businessPerformanceService.getOverview(filters);
    return {
      title: 'A&A Academy – Business Performance Report',
      reportKey: ReportExportKey.BUSINESS_PERFORMANCE,
      generatedAt: new Date(),
      filters,
      columns: [
        { header: 'Category', key: 'category', width: 25 },
        { header: 'Metric', key: 'metric', width: 25 },
        { header: 'Value', key: 'value', width: 20 },
      ],
      rows: [
        { category: 'Students', metric: 'Total', value: data.students.total },
        {
          category: 'Students',
          metric: 'Active',
          value: data.students.active,
        },
        { category: 'Students', metric: 'New', value: data.students.new },
        {
          category: 'Enrollments',
          metric: 'Total',
          value: data.enrollments.total,
        },
        {
          category: 'Enrollments',
          metric: 'Active',
          value: data.enrollments.active,
        },
        {
          category: 'Enrollments',
          metric: 'Completed',
          value: data.enrollments.completed,
        },
        {
          category: 'Revenue',
          metric: 'Gross',
          value: data.revenue.grossRevenue,
        },
        {
          category: 'Revenue',
          metric: 'Refunds',
          value: data.revenue.refunds,
        },
        { category: 'Revenue', metric: 'Net', value: data.revenue.netRevenue },
        {
          category: 'Revenue',
          metric: 'Outstanding Balance',
          value: data.revenue.outstandingBalance,
        },
        {
          category: 'Courses',
          metric: 'Total',
          value: data.courses.total,
        },
        {
          category: 'Courses',
          metric: 'Active',
          value: data.courses.active,
        },
        {
          category: 'Memberships',
          metric: 'Total',
          value: data.memberships.total,
        },
        {
          category: 'Memberships',
          metric: 'Active',
          value: data.memberships.active,
        },
        {
          category: 'Memberships',
          metric: 'Expired',
          value: data.memberships.expired,
        },
        {
          category: 'Certificates',
          metric: 'Issued',
          value: data.certificates.issued,
        },
        {
          category: 'Certificates',
          metric: 'Revoked',
          value: data.certificates.revoked,
        },
        {
          category: 'LMS',
          metric: 'Active Learners',
          value: data.lms.activeLearners,
        },
        {
          category: 'LMS',
          metric: 'Avg Progress (%)',
          value: data.lms.averageProgress,
        },
        {
          category: 'Events',
          metric: 'Total',
          value: data.events.total,
        },
        {
          category: 'Events',
          metric: 'Approved Registrations',
          value: data.events.approvedRegistrations,
        },
        {
          category: 'Workforce',
          metric: 'Total Staff',
          value: data.workforce.totalStaff,
        },
        {
          category: 'Workforce',
          metric: 'Total Trainers',
          value: data.workforce.totalTrainers,
        },
      ],
    };
  }
}
