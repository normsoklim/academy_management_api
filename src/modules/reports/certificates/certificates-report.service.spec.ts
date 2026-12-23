import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';

import { CertificatesReportService } from './certificates-report.service.js';
import { AuditLogsService } from '../../audit-logs/audit-logs.service.js';

describe('CertificatesReportService', () => {
  let service: CertificatesReportService;
  let dataSource: { query: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    dataSource = { query: vi.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        CertificatesReportService,
        { provide: DataSource, useValue: dataSource },
        { provide: AuditLogsService, useValue: { record: vi.fn() } },
      ],
    }).compile();

    service = module.get<CertificatesReportService>(CertificatesReportService);
  });

  describe('getOverview', () => {
    it('returns certificate KPIs', async () => {
      dataSource.query.mockResolvedValue([{
        total: '320', issued: '300', revoked: '15', pending: '5', distinct_students: '240',
      }]);

      const result = await service.getOverview({});

      expect(result.totalCertificates).toBe(320);
      expect(result.issuedCertificates).toBe(300);
      expect(result.revokedCertificates).toBe(15);
      expect(result.pendingCertificates).toBe(5);
      expect(result.distinctStudents).toBe(240);
    });

    it('returns zeros for empty database', async () => {
      dataSource.query.mockResolvedValue([{
        total: '0', issued: '0', revoked: '0', pending: '0', distinct_students: '0',
      }]);

      const result = await service.getOverview({});

      expect(result.totalCertificates).toBe(0);
      expect(result.distinctStudents).toBe(0);
    });
  });

  describe('getTrends', () => {
    it('returns monthly issuance trends', async () => {
      dataSource.query.mockResolvedValue([
        { period: '2026-11', total: '120' },
        { period: '2026-12', total: '145' },
      ]);

      const result = await service.getTrends({ groupBy: 'MONTH' });

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({ period: '2026-11', totalIssued: 120 });
      expect(result[1]).toEqual({ period: '2026-12', totalIssued: 145 });
    });
  });

  describe('getStatusDistribution', () => {
    it('returns status breakdown', async () => {
      dataSource.query.mockResolvedValue([
        { status: 'ISSUED', total: '300' },
        { status: 'REVOKED', total: '15' },
      ]);

      const result = await service.getStatusDistribution({});

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({ status: 'ISSUED', totalCertificates: 300 });
    });
  });

  describe('getCourseDistribution', () => {
    it('returns certificates by course', async () => {
      dataSource.query.mockResolvedValue([
        { course_id: 'c-1', course_name: 'Web Dev', total: '150', distinct_students: '90' },
        { course_id: 'c-2', course_name: 'Math', total: '100', distinct_students: '80' },
      ]);

      const result = await service.getCourseDistribution({});

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        courseId: 'c-1',
        courseName: 'Web Dev',
        totalCertificates: 150,
        distinctStudents: 90,
      });
    });
  });

  describe('getBatchDistribution', () => {
    it('returns certificates by batch', async () => {
      dataSource.query.mockResolvedValue([
        { batch_id: 'b-1', batch_name: 'BATCH-A', total: '90' },
        { batch_id: 'b-2', batch_name: 'BATCH-B', total: '60' },
      ]);

      const result = await service.getBatchDistribution({});

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        batchId: 'b-1',
        batchName: 'BATCH-A',
        totalCertificates: 90,
      });
    });
  });

  describe('getRevocations', () => {
    it('returns revocation stats and trends', async () => {
      dataSource.query
        .mockResolvedValueOnce([{ total: '15' }])
        .mockResolvedValueOnce([
          { period: '2026-12', total: '5' },
        ]);

      const result = await service.getRevocations({});

      expect(result.totalRevoked).toBe(15);
      expect(result.revocationTrends).toHaveLength(1);
      expect(result.revocationTrends[0]).toEqual({ period: '2026-12', totalIssued: 5 });
    });
  });

  describe('getStudentDistribution', () => {
    it('returns student certificate distribution', async () => {
      dataSource.query.mockResolvedValue([
        { student_id: 's-1', student_name: 'Sok Dara', total: '3' },
        { student_id: 's-2', student_name: 'Jane Doe', total: '2' },
      ]);

      const result = await service.getStudentDistribution({});

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        studentId: 's-1',
        studentName: 'Sok Dara',
        totalCertificates: 3,
      });
    });
  });

  describe('getGrowth', () => {
    it('compares issuance between periods', async () => {
      dataSource.query
        .mockResolvedValueOnce([{ total: '45' }])
        .mockResolvedValueOnce([{ total: '30' }]);

      const result = await service.getGrowth({
        startDate: '2026-12-01',
        endDate: '2026-12-22',
      });

      expect(result.currentPeriod).toBe(45);
      expect(result.previousPeriod).toBe(30);
      expect(result.growthPercentage).toBe(50);
    });

    it('returns null growth percentage when previous period is zero', async () => {
      dataSource.query
        .mockResolvedValueOnce([{ total: '10' }])
        .mockResolvedValueOnce([{ total: '0' }]);

      const result = await service.getGrowth({
        startDate: '2026-12-01',
        endDate: '2026-12-22',
      });

      expect(result.growthPercentage).toBeNull();
    });
  });
});
