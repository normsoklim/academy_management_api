import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';

import { EnrollmentsReportService } from './enrollments-report.service.js';
import { ReportGroupBy } from '../students/dto/student-report-filter.dto.js';
import { AuditLogsService } from '../../audit-logs/audit-logs.service.js';

describe('EnrollmentsReportService', () => {
  let service: EnrollmentsReportService;
  let dataSource: { query: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    dataSource = { query: vi.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EnrollmentsReportService,
        { provide: DataSource, useValue: dataSource },
        { provide: AuditLogsService, useValue: { record: vi.fn() } },
      ],
    }).compile();

    service = module.get<EnrollmentsReportService>(EnrollmentsReportService);
  });

  describe('getOverview', () => {
    it('returns enrollment KPIs', async () => {
      dataSource.query.mockResolvedValue([{
        total: '320', active: '200', completed: '80', cancelled: '30', pending: '10',
      }]);

      const result = await service.getOverview({});

      expect(result.totalEnrollments).toBe(320);
      expect(result.activeEnrollments).toBe(200);
      expect(result.completedEnrollments).toBe(80);
      expect(result.cancelledEnrollments).toBe(30);
      expect(result.pendingEnrollments).toBe(10);
    });

    it('returns zeros for empty database', async () => {
      dataSource.query.mockResolvedValue([{
        total: '0', active: '0', completed: '0', cancelled: '0', pending: '0',
      }]);

      const result = await service.getOverview({});

      expect(result.totalEnrollments).toBe(0);
      expect(result.activeEnrollments).toBe(0);
      expect(result.completedEnrollments).toBe(0);
      expect(result.cancelledEnrollments).toBe(0);
      expect(result.pendingEnrollments).toBe(0);
    });
  });

  describe('getTrends', () => {
    it('returns monthly trends', async () => {
      dataSource.query.mockResolvedValue([
        { period: '2026-11', total: '120' },
        { period: '2026-12', total: '145' },
      ]);

      const result = await service.getTrends({
        groupBy: ReportGroupBy.MONTH,
      });

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({ period: '2026-11', totalEnrollments: 120 });
      expect(result[1]).toEqual({ period: '2026-12', totalEnrollments: 145 });
    });
  });

  describe('getStatusDistribution', () => {
    it('returns counts by status', async () => {
      dataSource.query.mockResolvedValue([
        { status: 'active', total: '200' },
        { status: 'completed', total: '80' },
        { status: 'cancelled', total: '30' },
        { status: 'pending', total: '10' },
      ]);

      const result = await service.getStatusDistribution({});

      expect(result).toHaveLength(4);
      expect(result[0]).toEqual({ status: 'active', totalEnrollments: 200 });
    });
  });

  describe('getCourseDistribution', () => {
    it('returns enrollment by course', async () => {
      dataSource.query.mockResolvedValue([
        { id: 'c-1', name: 'English 101', total: '150' },
        { id: 'c-2', name: 'Math 201', total: '100' },
      ]);

      const result = await service.getCourseDistribution({});

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        id: 'c-1', name: 'English 101', totalEnrollments: 150,
      });
    });
  });

  describe('getBatchDistribution', () => {
    it('returns enrollment by batch', async () => {
      dataSource.query.mockResolvedValue([
        { id: 'b-1', name: 'BATCH-A', total: '90' },
        { id: 'b-2', name: 'BATCH-B', total: '60' },
      ]);

      const result = await service.getBatchDistribution({});

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({ id: 'b-1', name: 'BATCH-A', totalEnrollments: 90 });
    });
  });

  describe('getCompletion', () => {
    it('returns completion statistics', async () => {
      dataSource.query.mockResolvedValue([{
        total_eligible: '290', completed: '80', in_progress: '210',
      }]);

      const result = await service.getCompletion({});

      expect(result.totalEligible).toBe(290);
      expect(result.completed).toBe(80);
      expect(result.inProgress).toBe(210);
      expect(result.completionRate).toBe(28); // round(80/290*100)=28
    });

    it('returns zero completion rate when no eligible enrollments', async () => {
      dataSource.query.mockResolvedValue([{
        total_eligible: '0', completed: '0', in_progress: '0',
      }]);

      const result = await service.getCompletion({});

      expect(result.completionRate).toBe(0);
    });
  });

  describe('getCancellations', () => {
    it('returns cancellation statistics', async () => {
      dataSource.query.mockResolvedValue([{
        total_cancelled: '30', total_eligible: '290',
      }]);

      const result = await service.getCancellations({});

      expect(result.totalCancelled).toBe(30);
      expect(result.cancellationRate).toBe(10); // round(30/290*100)=10
    });
  });

  describe('getGrowth', () => {
    it('compares two periods', async () => {
      dataSource.query
        .mockResolvedValueOnce([{ total: '45' }])
        .mockResolvedValueOnce([{ total: '30' }]);

      const result = await service.getGrowth({
        currentStartDate: '2026-12-01',
        currentEndDate: '2026-12-22',
        previousStartDate: '2026-11-09',
        previousEndDate: '2026-11-30',
      });

      expect(result.currentPeriod).toBe(45);
      expect(result.previousPeriod).toBe(30);
      expect(result.growth).toBe(15);
      expect(result.growthPercentage).toBe(50);
    });

    it('returns null growth percentage when previous period is zero', async () => {
      dataSource.query
        .mockResolvedValueOnce([{ total: '10' }])
        .mockResolvedValueOnce([{ total: '0' }]);

      const result = await service.getGrowth({
        currentStartDate: '2026-12-01',
        currentEndDate: '2026-12-22',
        previousStartDate: '2026-11-01',
        previousEndDate: '2026-11-30',
      });

      expect(result.growthPercentage).toBeNull();
    });
  });
});
