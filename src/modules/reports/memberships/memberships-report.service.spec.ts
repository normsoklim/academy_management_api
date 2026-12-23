import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';

import { MembershipsReportService } from './memberships-report.service.js';
import { AuditLogsService } from '../../audit-logs/audit-logs.service.js';

describe('MembershipsReportService', () => {
  let service: MembershipsReportService;
  let dataSource: { query: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    dataSource = { query: vi.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MembershipsReportService,
        { provide: DataSource, useValue: dataSource },
        { provide: AuditLogsService, useValue: { record: vi.fn() } },
      ],
    }).compile();

    service = module.get<MembershipsReportService>(MembershipsReportService);
  });

  describe('getOverview', () => {
    it('returns membership KPIs', async () => {
      dataSource.query.mockResolvedValue([{
        total: '300', active: '250', expired: '30', pending: '10', cancelled: '10', distinct_members: '240',
      }]);

      const result = await service.getOverview({});

      expect(result.totalMemberships).toBe(300);
      expect(result.activeMemberships).toBe(250);
      expect(result.expiredMemberships).toBe(30);
      expect(result.pendingMemberships).toBe(10);
      expect(result.cancelledMemberships).toBe(10);
      expect(result.distinctMembers).toBe(240);
    });

    it('returns zeros for empty database', async () => {
      dataSource.query.mockResolvedValue([{
        total: '0', active: '0', expired: '0', pending: '0', cancelled: '0', distinct_members: '0',
      }]);

      const result = await service.getOverview({});

      expect(result.totalMemberships).toBe(0);
      expect(result.distinctMembers).toBe(0);
    });
  });

  describe('getTypeDistribution', () => {
    it('returns membership by type', async () => {
      dataSource.query.mockResolvedValue([
        { id: 'm-1', name: 'Silver', total: '150', active: '120' },
        { id: 'm-2', name: 'Gold', total: '100', active: '80' },
      ]);

      const result = await service.getTypeDistribution({});

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        membershipTypeId: 'm-1',
        membershipTypeName: 'Silver',
        totalMemberships: 150,
        activeMemberships: 120,
      });
    });
  });

  describe('getTrends', () => {
    it('returns monthly trends', async () => {
      dataSource.query.mockResolvedValue([
        { period: '2026-11', total: '120' },
        { period: '2026-12', total: '145' },
      ]);

      const result = await service.getTrends({ groupBy: 'MONTH' });

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({ period: '2026-11', totalMemberships: 120 });
      expect(result[1]).toEqual({ period: '2026-12', totalMemberships: 145 });
    });
  });

  describe('getStatusDistribution', () => {
    it('returns status breakdown', async () => {
      dataSource.query.mockResolvedValue([
        { status: 'active', total: '250' },
        { status: 'expired', total: '30' },
        { status: 'cancelled', total: '10' },
        { status: 'pending_payment', total: '10' },
      ]);

      const result = await service.getStatusDistribution({});

      expect(result).toHaveLength(4);
      expect(result[0]).toEqual({ status: 'active', totalMemberships: 250 });
    });
  });

  describe('getGrowth', () => {
    it('compares two periods', async () => {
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

  describe('getRenewals', () => {
    it('returns renewal statistics', async () => {
      dataSource.query.mockResolvedValue([{ renewals: '20', eligible: '50' }]);

      const result = await service.getRenewals({});

      expect(result.totalRenewals).toBe(20);
      expect(result.eligibleMemberships).toBe(50);
      expect(result.renewalRate).toBe(40); // round(20/50*100)=40
    });

    it('returns null renewal rate when no eligible memberships', async () => {
      dataSource.query.mockResolvedValue([{ renewals: '0', eligible: '0' }]);

      const result = await service.getRenewals({});

      expect(result.renewalRate).toBeNull();
    });
  });

  describe('getExpirations', () => {
    it('returns expiration stats', async () => {
      dataSource.query
        .mockResolvedValueOnce([{ total: '30' }])
        .mockResolvedValueOnce([
          { period: '2026-12', total: '145' },
        ]);

      const result = await service.getExpirations({});

      expect(result.expiredMemberships).toBe(30);
      expect(result.expirationTrends).toHaveLength(1);
    });
  });

  describe('getUpcomingExpirations', () => {
    it('returns memberships expiring soon', async () => {
      dataSource.query.mockResolvedValue([
        {
          id: 'mem-1', student_id: 'stu-1', plan_name: 'Silver',
          end_date: new Date('2026-12-30'), days_until: '8',
        },
      ]);

      const result = await service.getUpcomingExpirations({});

      expect(result).toHaveLength(1);
      expect(result[0].membershipId).toBe('mem-1');
      expect(result[0].memberId).toBe('stu-1');
      expect(result[0].membershipTypeName).toBe('Silver');
      expect(result[0].daysUntilExpiration).toBe(8);
    });
  });

  describe('getRevenue', () => {
    it('returns membership revenue per currency', async () => {
      dataSource.query.mockResolvedValue([
        { currency: 'USD', gross: '6000', refunds: '500', net: '5500' },
        { currency: 'KHR', gross: '4000', refunds: '0', net: '4000' },
      ]);

      const result = await service.getRevenue({});

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        currency: 'USD',
        grossRevenue: 6000,
        refunds: 500,
        netRevenue: 5500,
      });
    });
  });
});
