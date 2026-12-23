import { Test, TestingModule } from '@nestjs/testing';

import { BusinessPerformanceService } from './business-performance.service.js';
import { DashboardService } from '../dashboard/dashboard.service.js';
import { StudentsReportService } from '../students/students-report.service.js';
import { EnrollmentsReportService } from '../enrollments/enrollments-report.service.js';
import { RevenueReportService } from '../revenue/revenue-report.service.js';
import { CoursesReportService } from '../courses/courses-report.service.js';
import { MembershipsReportService } from '../memberships/memberships-report.service.js';
import { CertificatesReportService } from '../certificates/certificates-report.service.js';
import { LmsReportService } from '../lms/lms-report.service.js';
import { EventsReportService } from '../events/events-report.service.js';
import { StaffTrainersReportService } from '../staff-trainers/staff-trainers-report.service.js';
import { DataSource } from 'typeorm';

const mockDashboardService = { getOverview: vi.fn() };
const mockStudentsService = { getOverview: vi.fn() };
const mockEnrollmentsService = { getOverview: vi.fn() };
const mockRevenueService = { getOverview: vi.fn() };
const mockCoursesService = { getOverview: vi.fn() };
const mockMembershipsService = { getOverview: vi.fn() };
const mockCertificatesService = { getOverview: vi.fn() };
const mockLmsService = { getOverview: vi.fn() };
const mockEventsService = {
  getOverview: vi.fn(),
  getRegistrationOverview: vi.fn(),
};
const mockStaffTrainersService = { getOverview: vi.fn() };
const mockDataSource = { query: vi.fn() };

describe('BusinessPerformanceService', () => {
  let service: BusinessPerformanceService;

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        BusinessPerformanceService,
        { provide: DashboardService, useValue: mockDashboardService },
        { provide: StudentsReportService, useValue: mockStudentsService },
        { provide: EnrollmentsReportService, useValue: mockEnrollmentsService },
        { provide: RevenueReportService, useValue: mockRevenueService },
        { provide: CoursesReportService, useValue: mockCoursesService },
        { provide: MembershipsReportService, useValue: mockMembershipsService },
        { provide: CertificatesReportService, useValue: mockCertificatesService },
        { provide: LmsReportService, useValue: mockLmsService },
        { provide: EventsReportService, useValue: mockEventsService },
        { provide: StaffTrainersReportService, useValue: mockStaffTrainersService },
        { provide: DataSource, useValue: mockDataSource },
      ],
    }).compile();

    service = module.get(BusinessPerformanceService);
  });

  describe('getOverview', () => {
    it('combines all reporting categories into overview', async () => {
      mockStudentsService.getOverview.mockResolvedValue({
        totalStudents: 1250,
        activeStudents: 1050,
        inactiveStudents: 200,
        newStudents: 45,
      });
      mockEnrollmentsService.getOverview.mockResolvedValue({
        totalEnrollments: 850,
        activeEnrollments: 420,
        completedEnrollments: 350,
        cancelledEnrollments: 80,
        pendingEnrollments: 0,
      });
      mockRevenueService.getOverview.mockResolvedValue([
        {
          currency: 'USD',
          grossRevenue: 12500,
          refundedAmount: 500,
          netRevenue: 12000,
          outstandingBalance: 2300,
        },
      ]);
      mockCoursesService.getOverview.mockResolvedValue({
        totalCourses: 30,
        activeCourses: 25,
        inactiveCourses: 5,
      });
      mockMembershipsService.getOverview.mockResolvedValue({
        totalMemberships: 300,
        activeMemberships: 250,
        expiredMemberships: 50,
        pendingMemberships: 0,
        cancelledMemberships: 0,
        distinctMembers: 280,
      });
      mockCertificatesService.getOverview.mockResolvedValue({
        totalCertificates: 320,
        issuedCertificates: 300,
        revokedCertificates: 5,
        pendingCertificates: 15,
        distinctStudents: 280,
      });
      mockLmsService.getOverview.mockResolvedValue({
        totalLearners: 800,
        activeLearners: 600,
        totalLearningModules: 40,
        totalLessons: 400,
        completedLessons: 300,
        inProgressLessons: 80,
        averageProgress: 75,
      });
      mockEventsService.getOverview.mockResolvedValue({
        totalEvents: 20,
        draftEvents: 2,
        publishedEvents: 15,
        completedEvents: 3,
        cancelledEvents: 0,
      });
      mockEventsService.getRegistrationOverview.mockResolvedValue({
        totalRegistrations: 500,
        approvedRegistrations: 450,
        pendingRegistrations: 30,
        rejectedRegistrations: 5,
        cancelledRegistrations: 10,
        waitlistedRegistrations: 5,
      });
      mockStaffTrainersService.getOverview.mockResolvedValue({
        totalWorkforce: 60,
        totalStaff: 40,
        totalTrainers: 20,
        activeStaff: 38,
        inactiveStaff: 2,
        activeTrainers: 18,
        inactiveTrainers: 2,
      });

      const result = await service.getOverview({
        startDate: '2026-12-01',
        endDate: '2026-12-22',
        currency: 'USD',
      });

      expect(result.students).toEqual({
        total: 1250,
        active: 1050,
        new: 45,
      });
      expect(result.enrollments).toEqual({
        total: 850,
        active: 420,
        completed: 350,
      });
      expect(result.revenue).toEqual({
        currency: 'USD',
        grossRevenue: 12500,
        refunds: 500,
        netRevenue: 12000,
        outstandingBalance: 2300,
      });
      expect(result.courses).toEqual({ total: 30, active: 25 });
      expect(result.memberships).toEqual({
        total: 300,
        active: 250,
        expired: 50,
      });
      expect(result.certificates).toEqual({ issued: 300, revoked: 5 });
      expect(result.lms).toEqual({ activeLearners: 600, averageProgress: 75 });
      expect(result.events).toEqual({
        total: 20,
        approvedRegistrations: 450,
      });
      expect(result.workforce).toEqual({
        totalStaff: 40,
        totalTrainers: 20,
      });
    });

    it('returns zeros for empty database', async () => {
      mockStudentsService.getOverview.mockResolvedValue({
        totalStudents: 0,
        activeStudents: 0,
        inactiveStudents: 0,
        newStudents: 0,
      });
      mockEnrollmentsService.getOverview.mockResolvedValue({
        totalEnrollments: 0,
        activeEnrollments: 0,
        completedEnrollments: 0,
        cancelledEnrollments: 0,
        pendingEnrollments: 0,
      });
      mockRevenueService.getOverview.mockResolvedValue([]);
      mockCoursesService.getOverview.mockResolvedValue({
        totalCourses: 0,
        activeCourses: 0,
        inactiveCourses: 0,
      });
      mockMembershipsService.getOverview.mockResolvedValue({
        totalMemberships: 0,
        activeMemberships: 0,
        expiredMemberships: 0,
        pendingMemberships: 0,
        cancelledMemberships: 0,
        distinctMembers: 0,
      });
      mockCertificatesService.getOverview.mockResolvedValue({
        totalCertificates: 0,
        issuedCertificates: 0,
        revokedCertificates: 0,
        pendingCertificates: 0,
        distinctStudents: 0,
      });
      mockLmsService.getOverview.mockResolvedValue({
        totalLearners: 0,
        activeLearners: 0,
        totalLearningModules: 0,
        totalLessons: 0,
        completedLessons: 0,
        inProgressLessons: 0,
        averageProgress: 0,
      });
      mockEventsService.getOverview.mockResolvedValue({
        totalEvents: 0,
        draftEvents: 0,
        publishedEvents: 0,
        completedEvents: 0,
        cancelledEvents: 0,
      });
      mockEventsService.getRegistrationOverview.mockResolvedValue({
        totalRegistrations: 0,
        approvedRegistrations: 0,
        pendingRegistrations: 0,
        rejectedRegistrations: 0,
        cancelledRegistrations: 0,
        waitlistedRegistrations: 0,
      });
      mockStaffTrainersService.getOverview.mockResolvedValue({
        totalWorkforce: 0,
        totalStaff: 0,
        totalTrainers: 0,
        activeStaff: 0,
        inactiveStaff: 0,
        activeTrainers: 0,
        inactiveTrainers: 0,
      });

      const result = await service.getOverview({});

      expect(result.students.total).toBe(0);
      expect(result.enrollments.total).toBe(0);
      expect(result.revenue.currency).toBe('USD');
      expect(result.revenue.grossRevenue).toBe(0);
      expect(result.courses.total).toBe(0);
      expect(result.memberships.total).toBe(0);
      expect(result.certificates.issued).toBe(0);
      expect(result.lms.activeLearners).toBe(0);
      expect(result.events.total).toBe(0);
      expect(result.workforce.totalStaff).toBe(0);
      expect(result.workforce.totalTrainers).toBe(0);
    });
  });

  describe('getTrends', () => {
    it('returns business performance trends', async () => {
      mockDataSource.query.mockResolvedValue([
        {
          period: '2026-11',
          new_students: '40',
          new_enrollments: '60',
          net_revenue: '10000',
          certificates_issued: '30',
          approved_event_registrations: '80',
        },
        {
          period: '2026-12',
          new_students: '45',
          new_enrollments: '80',
          net_revenue: '12000',
          certificates_issued: '40',
          approved_event_registrations: '120',
        },
      ]);

      const result = await service.getTrends({
        startDate: '2026-12-01',
        endDate: '2026-12-22',
        groupBy: 'MONTH',
      });

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        period: '2026-11',
        newStudents: 40,
        newEnrollments: 60,
        netRevenue: 10000,
        certificatesIssued: 30,
        approvedEventRegistrations: 80,
      });
    });
  });

  describe('getComparison', () => {
    it('compares current and previous periods', async () => {
      // Current period
      mockStudentsService.getOverview.mockResolvedValue({
        totalStudents: 1250,
        activeStudents: 1050,
        newStudents: 45,
      });
      mockEnrollmentsService.getOverview.mockResolvedValue({
        totalEnrollments: 850,
        activeEnrollments: 420,
        completedEnrollments: 350,
        cancelledEnrollments: 80,
        pendingEnrollments: 0,
      });
      mockRevenueService.getOverview.mockResolvedValue([
        {
          currency: 'USD',
          grossRevenue: 12500,
          refundedAmount: 500,
          netRevenue: 12000,
          outstandingBalance: 2300,
        },
      ]);
      mockCoursesService.getOverview.mockResolvedValue({
        totalCourses: 30,
        activeCourses: 25,
        inactiveCourses: 5,
      });
      mockMembershipsService.getOverview.mockResolvedValue({
        totalMemberships: 300,
        activeMemberships: 250,
        expiredMemberships: 50,
        pendingMemberships: 0,
        cancelledMemberships: 0,
        distinctMembers: 280,
      });
      mockCertificatesService.getOverview.mockResolvedValue({
        totalCertificates: 320,
        issuedCertificates: 300,
        revokedCertificates: 5,
        pendingCertificates: 15,
        distinctStudents: 280,
      });
      mockLmsService.getOverview.mockResolvedValue({
        totalLearners: 800,
        activeLearners: 600,
        totalLearningModules: 40,
        totalLessons: 400,
        completedLessons: 300,
        inProgressLessons: 80,
        averageProgress: 75,
      });
      mockEventsService.getOverview.mockResolvedValue({
        totalEvents: 20,
        draftEvents: 2,
        publishedEvents: 15,
        completedEvents: 3,
        cancelledEvents: 0,
      });
      mockEventsService.getRegistrationOverview.mockResolvedValue({
        totalRegistrations: 500,
        approvedRegistrations: 450,
        pendingRegistrations: 30,
        rejectedRegistrations: 5,
        cancelledRegistrations: 10,
        waitlistedRegistrations: 5,
      });
      mockStaffTrainersService.getOverview.mockResolvedValue({
        totalWorkforce: 60,
        totalStaff: 40,
        totalTrainers: 20,
        activeStaff: 38,
        inactiveStaff: 2,
        activeTrainers: 18,
        inactiveTrainers: 2,
      });

      const result = await service.getComparison({
        startDate: '2026-12-01',
        endDate: '2026-12-22',
      });

      expect(result.currentPeriod.totalStudents).toBe(1250);
      expect(result.previousPeriod.totalStudents).toBe(1250);
      expect(result.percentageChanges.totalStudents).toBe(0);
    });
  });

  describe('getRevenuePerformance', () => {
    it('delegates to revenue service', async () => {
      mockRevenueService.getOverview.mockResolvedValue([
        { currency: 'USD', grossRevenue: 12500, refundedAmount: 500, netRevenue: 12000, outstandingBalance: 2300 },
      ]);

      const result = await service.getRevenuePerformance({
        startDate: '2026-12-01',
        endDate: '2026-12-22',
        currency: 'USD',
      });

      expect(result).toHaveLength(1);
      expect(result[0].currency).toBe('USD');
      expect(mockRevenueService.getOverview).toHaveBeenCalledWith({
        startDate: '2026-12-01',
        endDate: '2026-12-22',
        currency: 'USD',
      });
    });
  });

  describe('getStudentPerformance', () => {
    it('delegates to students service', async () => {
      mockStudentsService.getOverview.mockResolvedValue({
        totalStudents: 1250,
        activeStudents: 1050,
        inactiveStudents: 200,
        newStudents: 45,
      });

      const result = await service.getStudentPerformance({
        startDate: '2026-12-01',
        endDate: '2026-12-22',
      });

      expect(result.totalStudents).toBe(1250);
    });
  });

  describe('getCoursePerformance', () => {
    it('delegates to courses service', async () => {
      mockCoursesService.getOverview.mockResolvedValue({
        totalCourses: 30,
        activeCourses: 25,
        inactiveCourses: 5,
      });

      const result = await service.getCoursePerformance();
      expect((result as { totalCourses: number }).totalCourses).toBe(30);
    });
  });

  describe('getWorkforcePerformance', () => {
    it('delegates to staff-trainers service', async () => {
      mockStaffTrainersService.getOverview.mockResolvedValue({
        totalWorkforce: 60,
        totalStaff: 40,
        totalTrainers: 20,
        activeStaff: 38,
        inactiveStaff: 2,
        activeTrainers: 18,
        inactiveTrainers: 2,
      });

      const result = await service.getWorkforcePerformance({});
      expect(result.totalStaff).toBe(40);
      expect(result.totalTrainers).toBe(20);
    });
  });
});
