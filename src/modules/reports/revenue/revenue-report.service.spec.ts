import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';

import { RevenueReportService } from './revenue-report.service.js';
import { RevenueGroupBy } from './dto/revenue-report-filter.dto.js';
import { AuditLogsService } from '../../audit-logs/audit-logs.service.js';

describe('RevenueReportService', () => {
  let service: RevenueReportService;
  let dataSource: { query: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    dataSource = { query: vi.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        RevenueReportService,
        { provide: DataSource, useValue: dataSource },
        { provide: AuditLogsService, useValue: { record: vi.fn() } },
      ],
    }).compile();

    service = module.get<RevenueReportService>(RevenueReportService);
  });

  describe('getOverview', () => {
    it('returns per-currency revenue KPIs', async () => {
      dataSource.query
        .mockResolvedValueOnce([
          { currency: 'USD', gross: '12500', refunded: '500', net: '12000' },
        ])
        .mockResolvedValueOnce([{ currency: 'USD', total_outstanding: '2300', unpaid_count: '5', overdue_count: '2' }]);

      const result = await service.getOverview({ currency: 'USD' });

      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({
        currency: 'USD',
        grossRevenue: 12500,
        refundedAmount: 500,
        netRevenue: 12000,
        outstandingBalance: 2300,
      });
    });

    it('returns zeros for empty database', async () => {
      dataSource.query
        .mockResolvedValueOnce([{ currency: 'USD', gross: '0', refunded: '0', net: '0' }])
        .mockResolvedValueOnce([{ currency: 'USD', total_outstanding: '0', unpaid_count: '0', overdue_count: '0' }]);

      const result = await service.getOverview({});

      expect(result[0].grossRevenue).toBe(0);
      expect(result[0].netRevenue).toBe(0);
      expect(result[0].outstandingBalance).toBe(0);
    });
  });

  describe('getTrends', () => {
    it('returns monthly revenue trends', async () => {
      dataSource.query.mockResolvedValue([
        { period: '2026-11', currency: 'USD', gross: '10000', refunded: '200', net: '9800' },
        { period: '2026-12', currency: 'USD', gross: '12500', refunded: '500', net: '12000' },
      ]);

      const result = await service.getTrends({
        groupBy: RevenueGroupBy.MONTH,
      });

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        period: '2026-11',
        currency: 'USD',
        grossRevenue: 10000,
        refundedAmount: 200,
        netRevenue: 9800,
      });
    });
  });

  describe('getPaymentStatus', () => {
    it('returns status distribution', async () => {
      dataSource.query.mockResolvedValue([
        { status: 'succeeded', currency: 'USD', count: '100', amount: '12000' },
        { status: 'pending', currency: 'USD', count: '10', amount: '0' },
      ]);

      const result = await service.getPaymentStatus({});

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        status: 'succeeded',
        currency: 'USD',
        totalPayments: 100,
        totalAmount: 12000,
      });
    });
  });

  describe('getPaymentMethods', () => {
    it('returns revenue by payment method', async () => {
      dataSource.query.mockResolvedValue([
        { method: 'khqr', currency: 'USD', count: '60', amount: '8000' },
        { method: 'cash', currency: 'USD', count: '40', amount: '4000' },
      ]);

      const result = await service.getPaymentMethods({});

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        paymentMethod: 'khqr',
        currency: 'USD',
        totalPayments: 60,
        totalRevenue: 8000,
      });
    });
  });

  describe('getOutstanding', () => {
    it('returns outstanding balances', async () => {
      dataSource.query.mockResolvedValue([
        {
          currency: 'USD',
          total_outstanding: '2300',
          unpaid_count: '5',
          overdue_count: '2',
        },
      ]);

      const result = await service.getOutstanding({});

      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({
        currency: 'USD',
        totalOutstanding: 2300,
        unpaidCount: 5,
        overdueCount: 2,
      });
    });
  });

  describe('getByCourse', () => {
    it('returns revenue by course', async () => {
      dataSource.query.mockResolvedValue([
        { id: 'c-1', name: 'English 101', currency: 'USD', amount: '5000' },
        { id: 'c-2', name: 'Math 201', currency: 'USD', amount: '3000' },
      ]);

      const result = await service.getByCourse({});

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        courseId: 'c-1',
        courseName: 'English 101',
        currency: 'USD',
        netRevenue: 5000,
      });
    });
  });

  describe('getByMembership', () => {
    it('returns revenue by membership type', async () => {
      dataSource.query.mockResolvedValue([
        { id: 'm-1', name: 'Silver', currency: 'USD', amount: '4000' },
        { id: 'm-2', name: 'Gold', currency: 'USD', amount: '6000' },
      ]);

      const result = await service.getByMembership({});

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        membershipTypeId: 'm-1',
        membershipTypeName: 'Silver',
        currency: 'USD',
        netRevenue: 4000,
      });
    });
  });

  describe('getRefunds', () => {
    it('returns processed refunds', async () => {
      dataSource.query.mockResolvedValue([
        { currency: 'USD', count: '5', amount: '500' },
      ]);

      const result = await service.getRefunds({});

      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({ totalRefunds: 5, refundedAmount: 500 });
    });
  });

  describe('getGrowth', () => {
    it('compares two periods', async () => {
      dataSource.query
        .mockResolvedValueOnce([{ net: '12000' }])
        .mockResolvedValueOnce([{ net: '10000' }]);

      const result = await service.getGrowth({
        startDate: '2026-12-01',
        endDate: '2026-12-22',
      });

      expect(result).toHaveLength(1);
      expect(result[0].currentPeriodRevenue).toBe(12000);
      expect(result[0].previousPeriodRevenue).toBe(10000);
      expect(result[0].growth).toBe(2000);
      expect(result[0].growthPercentage).toBe(20);
    });

    it('returns null growth percentage when previous period is zero', async () => {
      dataSource.query
        .mockResolvedValueOnce([{ net: '1000' }])
        .mockResolvedValueOnce([{ net: '0' }]);

      const result = await service.getGrowth({
        startDate: '2026-12-01',
        endDate: '2026-12-22',
      });

      expect(result[0].growthPercentage).toBeNull();
    });
  });
});
