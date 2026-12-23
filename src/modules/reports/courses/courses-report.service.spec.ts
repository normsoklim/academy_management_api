import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';

import { CoursesReportService } from './courses-report.service.js';
import { ReportGroupBy } from '../students/dto/student-report-filter.dto.js';
import { AuditLogsService } from '../../audit-logs/audit-logs.service.js';

describe('CoursesReportService', () => {
  let service: CoursesReportService;
  let dataSource: { query: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    dataSource = { query: vi.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CoursesReportService,
        { provide: DataSource, useValue: dataSource },
        { provide: AuditLogsService, useValue: { record: vi.fn() } },
      ],
    }).compile();

    service = module.get<CoursesReportService>(CoursesReportService);
  });

  describe('getOverview', () => {
    it('returns course overview counts', async () => {
      dataSource.query.mockResolvedValue([{
        total: '30', active: '25', inactive: '5',
      }]);

      const result = await service.getOverview();

      expect(result.totalCourses).toBe(30);
      expect(result.activeCourses).toBe(25);
      expect(result.inactiveCourses).toBe(5);
    });

    it('returns zeros for empty database', async () => {
      dataSource.query.mockResolvedValue([{
        total: '0', active: '0', inactive: '0',
      }]);

      const result = await service.getOverview();

      expect(result.totalCourses).toBe(0);
      expect(result.activeCourses).toBe(0);
      expect(result.inactiveCourses).toBe(0);
    });
  });

  describe('getPopularity', () => {
    it('returns courses ranked by enrollment', async () => {
      dataSource.query.mockResolvedValue([
        { course_id: 'c-1', course_name: 'Web Dev', total: '150', active: '90', completed: '50' },
        { course_id: 'c-2', course_name: 'Math', total: '100', active: '60', completed: '30' },
      ]);

      const result = await service.getPopularity({ limit: 10 });

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        courseId: 'c-1',
        courseName: 'Web Dev',
        totalEnrollments: 150,
        activeEnrollments: 90,
        completedEnrollments: 50,
      });
    });
  });

  describe('getEnrollmentTrends', () => {
    it('returns monthly trends', async () => {
      dataSource.query.mockResolvedValue([
        { period: '2026-11', total: '120' },
        { period: '2026-12', total: '145' },
      ]);

      const result = await service.getEnrollmentTrends({
        groupBy: ReportGroupBy.MONTH,
      });

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({ period: '2026-11', totalEnrollments: 120 });
      expect(result[1]).toEqual({ period: '2026-12', totalEnrollments: 145 });
    });
  });

  describe('getPerformance', () => {
    it('returns course performance with completion rate', async () => {
      dataSource.query.mockResolvedValue([
        {
          course_id: 'c-1', course_name: 'Web Dev',
          total: '100', active: '40', completed: '50', cancelled: '10',
        },
      ]);

      const result = await service.getPerformance({});

      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({
        courseId: 'c-1',
        courseName: 'Web Dev',
        totalEnrollments: 100,
        activeEnrollments: 40,
        completedEnrollments: 50,
        cancelledEnrollments: 10,
        completionRate: 56, // round(50/90*100)=56
      });
    });

    it('returns null completion rate when no eligible enrollments', async () => {
      dataSource.query.mockResolvedValue([{
        course_id: 'c-1', course_name: 'Empty',
        total: '10', active: '0', completed: '0', cancelled: '10',
      }]);

      const result = await service.getPerformance({});

      expect(result[0].completionRate).toBeNull();
    });
  });

  describe('getCompletionRates', () => {
    it('delegates to getPerformance', async () => {
      dataSource.query.mockResolvedValue([
        { course_id: 'c-1', course_name: 'Web Dev', total: '50', active: '20', completed: '25', cancelled: '5' },
      ]);

      const result = await service.getCompletionRates({});

      expect(result).toHaveLength(1);
      expect(result[0].courseId).toBe('c-1');
    });
  });

  describe('getBatchPerformance', () => {
    it('returns batch performance', async () => {
      dataSource.query.mockResolvedValue([
        { batch_id: 'b-1', batch_name: 'BATCH-A', total: '30', completed: '20' },
        { batch_id: 'b-2', batch_name: 'BATCH-B', total: '20', completed: '5' },
      ]);

      const result = await service.getBatchPerformance({});

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        batchId: 'b-1',
        batchName: 'BATCH-A',
        totalEnrollments: 30,
        completedEnrollments: 20,
        completionRate: 67, // round(20/30*100)=67
      });
    });
  });

  describe('getRevenue', () => {
    it('returns revenue by course and currency', async () => {
      dataSource.query.mockResolvedValue([
        {
          course_id: 'c-1', course_name: 'Web Dev', currency: 'USD',
          gross: '6000', refunded: '500', net: '5500',
        },
      ]);

      const result = await service.getRevenue({});

      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({
        courseId: 'c-1',
        courseName: 'Web Dev',
        currency: 'USD',
        grossRevenue: 6000,
        refundedAmount: 500,
        netRevenue: 5500,
      });
    });
  });

  describe('getComparison', () => {
    it('returns comparison for selected courses', async () => {
      dataSource.query.mockResolvedValue([
        {
          course_id: 'c-1', course_name: 'Web Dev',
          total: '100', active: '40', completed: '50', cancelled: '10', net: '5500',
        },
      ]);

      const result = await service.getComparison(['c-1']);

      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({
        courseId: 'c-1',
        courseName: 'Web Dev',
        totalEnrollments: 100,
        activeEnrollments: 40,
        completedEnrollments: 50,
        cancelledEnrollments: 10,
        completionRate: 56,
        cancellationRate: 11,
        netRevenue: 5500,
      });
    });
  });

  describe('getGrowth', () => {
    it('compares enrollment growth by course', async () => {
      dataSource.query
        .mockResolvedValueOnce([
          { course_id: 'c-1', course_name: 'Web Dev', total: '45' },
        ])
        .mockResolvedValueOnce([
          { course_id: 'c-1', total: '30' },
        ]);

      const result = await service.getGrowth({
        startDate: '2026-12-01',
        endDate: '2026-12-22',
      });

      expect(result).toHaveLength(1);
      expect(result[0].courseId).toBe('c-1');
      expect(result[0].currentPeriod).toBe(45);
      expect(result[0].previousPeriod).toBe(30);
      expect(result[0].growth).toBe(15);
      expect(result[0].growthPercentage).toBe(50);
    });

    it('returns null growth percentage when previous period is zero', async () => {
      dataSource.query
        .mockResolvedValueOnce([
          { course_id: 'c-1', course_name: 'Web Dev', total: '10' },
        ])
        .mockResolvedValueOnce([
          { course_id: 'c-1', total: '0' },
        ]);

      const result = await service.getGrowth({
        startDate: '2026-12-01',
        endDate: '2026-12-22',
      });

      expect(result[0].growthPercentage).toBeNull();
    });
  });
});
