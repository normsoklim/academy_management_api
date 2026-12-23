import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';

import { DashboardService } from './dashboard.service.js';
import { AuditLogsService } from '../../audit-logs/audit-logs.service.js';

interface KpiRows {
  students: Record<string, string>;
  enrollments: Record<string, string>;
  revenue: Record<string, string>;
  outstanding: Record<string, string>;
  courses: Record<string, string>;
  memberships: Record<string, string>;
  certificates: Record<string, string>;
  lms: Record<string, string>;
  events: Record<string, string>;
  trainers: Record<string, string>;
}

function routeQuery(query: string, rows: KpiRows): Promise<unknown[]> {
  if (query.includes('vw_report_student_summary')) return Promise.resolve([rows.students]);
  if (query.includes('vw_report_enrollment_summary')) return Promise.resolve([rows.enrollments]);
  if (query.includes('vw_report_revenue_summary')) return Promise.resolve([rows.revenue]);
  if (query.includes('FROM invoices')) return Promise.resolve([rows.outstanding]);
  if (query.includes('vw_report_course_summary')) return Promise.resolve([rows.courses]);
  if (query.includes('vw_report_membership_summary')) return Promise.resolve([rows.memberships]);
  if (query.includes('vw_report_certificate_summary')) return Promise.resolve([rows.certificates]);
  if (query.includes('vw_report_lms_summary')) return Promise.resolve([rows.lms]);
  if (query.includes('vw_report_event_summary')) return Promise.resolve([rows.events]);
  if (query.includes('vw_report_staff_trainer_summary')) return Promise.resolve([rows.trainers]);
  return Promise.resolve([]);
}

const zeroRows: KpiRows = {
  students: { total: '0', active: '0', inactive: '0', new_this_period: '0' },
  enrollments: { total: '0', active: '0', completed: '0', cancelled: '0' },
  revenue: { gross: '0', refunded: '0', net: '0' },
  outstanding: { balance: '0' },
  courses: { total: '0', active: '0' },
  memberships: { total: '0', active: '0', expired: '0' },
  certificates: { issued: '0', revoked: '0' },
  lms: { active_learners: '0', completed_lessons: '0', total_lessons: '0' },
  events: { total: '0', published: '0', registrations: '0', approved_registrations: '0' },
  trainers: { total: '0', active: '0' },
};

const populatedRows: KpiRows = {
  students: { total: '1250', active: '1050', inactive: '200', new_this_period: '45' },
  enrollments: { total: '320', active: '280', completed: '30', cancelled: '10' },
  revenue: { gross: '12500', refunded: '500', net: '12000' },
  outstanding: { balance: '2300' },
  courses: { total: '30', active: '25' },
  memberships: { total: '300', active: '250', expired: '50' },
  certificates: { issued: '320', revoked: '5' },
  lms: { active_learners: '180', completed_lessons: '500', total_lessons: '600' },
  events: { total: '20', published: '8', registrations: '250', approved_registrations: '220' },
  trainers: { total: '40', active: '36' },
};

describe('DashboardService', () => {
  let service: DashboardService;
  let dataSource: { query: ReturnType<typeof vi.fn> };
  let auditLogsService: { record: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    dataSource = { query: vi.fn() };
    auditLogsService = { record: vi.fn().mockResolvedValue(undefined) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        DashboardService,
        { provide: DataSource, useValue: dataSource },
        { provide: AuditLogsService, useValue: auditLogsService },
      ],
    }).compile();

    service = module.get<DashboardService>(DashboardService);
  });

  describe('getOverview', () => {
    it('returns all KPI groups with safe zero values for empty database', async () => {
      dataSource.query.mockImplementation((sql: string) => routeQuery(sql, zeroRows));

      const result = await service.getOverview({});

      expect(result.students.total).toBe(0);
      expect(result.students.active).toBe(0);
      expect(result.students.inactive).toBe(0);
      expect(result.students.new).toBe(0);
      expect(result.enrollments.total).toBe(0);
      expect(result.revenue.grossRevenue).toBe(0);
      expect(result.revenue.netRevenue).toBe(0);
      expect(result.revenue.outstandingBalance).toBe(0);
      expect(result.courses.total).toBe(0);
      expect(result.memberships.total).toBe(0);
      expect(result.certificates.issued).toBe(0);
      expect(result.lms.activeLearners).toBe(0);
      expect(result.events.total).toBe(0);
      expect(result.staffTrainers.total).toBe(0);
    });

    it('returns actual values from reporting views', async () => {
      dataSource.query.mockImplementation((sql: string) => routeQuery(sql, populatedRows));

      const result = await service.getOverview({});

      expect(result.students.total).toBe(1250);
      expect(result.students.active).toBe(1050);
      expect(result.students.inactive).toBe(200);
      expect(result.students.new).toBe(45);
      expect(result.enrollments.total).toBe(320);
      expect(result.enrollments.active).toBe(280);
      expect(result.enrollments.completed).toBe(30);
      expect(result.enrollments.cancelled).toBe(10);
      expect(result.revenue.grossRevenue).toBe(12500);
      expect(result.revenue.refundedAmount).toBe(500);
      expect(result.revenue.netRevenue).toBe(12000);
      expect(result.revenue.outstandingBalance).toBe(2300);
      expect(result.revenue.currency).toBe('USD');
      expect(result.courses.total).toBe(30);
      expect(result.courses.active).toBe(25);
      expect(result.memberships.total).toBe(300);
      expect(result.memberships.active).toBe(250);
      expect(result.memberships.expired).toBe(50);
      expect(result.certificates.issued).toBe(320);
      expect(result.certificates.revoked).toBe(5);
      expect(result.lms.activeLearners).toBe(180);
      expect(result.events.total).toBe(20);
      expect(result.staffTrainers.total).toBe(40);
    });

    it('throws BadRequestException when startDate is after endDate', async () => {
      await expect(
        service.getOverview({
          startDate: '2026-12-22',
          endDate: '2026-12-01',
        }),
      ).rejects.toThrow('startDate must not be after endDate');
    });
  });

  describe('getStudentKpis', () => {
    it('returns student summary counts', async () => {
      dataSource.query.mockImplementation((sql: string) => routeQuery(sql, populatedRows));

      const result = await service.getStudentKpis({});

      expect(result.total).toBe(1250);
      expect(result.active).toBe(1050);
      expect(result.inactive).toBe(200);
      expect(result.new).toBe(45);
    });
  });

  describe('getRevenueKpis', () => {
    it('returns revenue with gross, refunded, net, and outstanding', async () => {
      dataSource.query.mockImplementation((sql: string) => routeQuery(sql, populatedRows));

      const result = await service.getRevenueKpis({});

      expect(result.grossRevenue).toBe(12500);
      expect(result.refundedAmount).toBe(500);
      expect(result.netRevenue).toBe(12000);
      expect(result.outstandingBalance).toBe(2300);
      expect(result.currency).toBe('USD');
    });
  });

  describe('getLmsKpis', () => {
    it('returns zero completion rate when no lessons exist', async () => {
      dataSource.query.mockImplementation((sql: string) => routeQuery(sql, zeroRows));

      const result = await service.getLmsKpis({});

      expect(result.activeLearners).toBe(0);
      expect(result.completionRate).toBe(0);
    });

    it('calculates completion rate as percentage', async () => {
      dataSource.query.mockImplementation((sql: string) => routeQuery(sql, populatedRows));

      const result = await service.getLmsKpis({});

      expect(result.activeLearners).toBe(180);
      expect(result.completionRate).toBe(83.33);
    });
  });
});
