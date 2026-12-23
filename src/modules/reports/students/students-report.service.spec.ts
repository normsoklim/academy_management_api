import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';

import { StudentsReportService } from './students-report.service.js';
import { ReportGroupBy } from './dto/student-report-filter.dto.js';
import { AuditLogsService } from '../../audit-logs/audit-logs.service.js';

describe('StudentsReportService', () => {
  let service: StudentsReportService;
  let dataSource: { query: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    dataSource = { query: vi.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StudentsReportService,
        { provide: DataSource, useValue: dataSource },
        { provide: AuditLogsService, useValue: { record: vi.fn() } },
      ],
    }).compile();

    service = module.get<StudentsReportService>(StudentsReportService);
  });

  describe('getOverview', () => {
    it('returns student KPIs', async () => {
      dataSource.query.mockResolvedValue([{
        total: '1250',
        active: '1050',
        inactive: '200',
        new_this_period: '45',
      }]);

      const result = await service.getOverview({});

      expect(result.totalStudents).toBe(1250);
      expect(result.activeStudents).toBe(1050);
      expect(result.inactiveStudents).toBe(200);
      expect(result.newStudents).toBe(45);
    });

    it('returns zeros for empty database', async () => {
      dataSource.query.mockResolvedValue([{
        total: '0', active: '0', inactive: '0', new_this_period: '0',
      }]);

      const result = await service.getOverview({});

      expect(result.totalStudents).toBe(0);
      expect(result.activeStudents).toBe(0);
      expect(result.inactiveStudents).toBe(0);
      expect(result.newStudents).toBe(0);
    });
  });

  describe('getRegistrationTrends', () => {
    it('returns monthly trends', async () => {
      dataSource.query.mockResolvedValue([
        { period: '2026-11', total: '120' },
        { period: '2026-12', total: '145' },
      ]);

      const result = await service.getRegistrationTrends({
        groupBy: ReportGroupBy.MONTH,
      });

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({ period: '2026-11', totalStudents: 120 });
      expect(result[1]).toEqual({ period: '2026-12', totalStudents: 145 });
    });
  });

  describe('getStatusDistribution', () => {
    it('returns counts by status', async () => {
      dataSource.query.mockResolvedValue([
        { status: 'active', total: '1050' },
        { status: 'inactive', total: '200' },
      ]);

      const result = await service.getStatusDistribution({});

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({ status: 'active', totalStudents: 1050 });
    });
  });

  describe('getDepartmentDistribution', () => {
    it('returns department breakdown', async () => {
      dataSource.query.mockResolvedValue([
        { department: 'Computer Science', total: '300' },
        { department: 'Business', total: '200' },
      ]);

      const result = await service.getDepartmentDistribution({});

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        departmentId: null,
        departmentName: 'Computer Science',
        totalStudents: 300,
      });
    });
  });

  describe('getGenderDistribution', () => {
    it('returns gender breakdown', async () => {
      dataSource.query.mockResolvedValue([
        { gender: 'male', total: '600' },
        { gender: 'female', total: '550' },
      ]);

      const result = await service.getGenderDistribution({});

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({ gender: 'male', totalStudents: 600 });
    });
  });

  describe('getAcademicYearDistribution', () => {
    it('returns registration-year breakdown', async () => {
      dataSource.query.mockResolvedValue([
        { year: '2025', total: '400' },
        { year: '2026', total: '850' },
      ]);

      const result = await service.getAcademicYearDistribution({});

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({ academicYear: '2025', totalStudents: 400 });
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
