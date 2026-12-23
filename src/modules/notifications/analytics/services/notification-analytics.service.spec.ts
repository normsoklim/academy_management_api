import { DataSource } from 'typeorm';
import { vi } from 'vitest';

import { NotificationAnalyticsService } from './notification-analytics.service.js';

describe('NotificationAnalyticsService', () => {
  let service: NotificationAnalyticsService;
  let queryMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    queryMock = vi.fn();
    const dataSource = { query: queryMock } as unknown as DataSource;
    service = new NotificationAnalyticsService(dataSource);
  });

  describe('getOverview', () => {
    it('returns notification counts with parameterized date filter', async () => {
      queryMock.mockResolvedValue([
        {
          total_notifications: '10',
          email_notifications: '6',
          in_app_notifications: '4',
        },
      ]);

      const result = await service.getOverview({
        startDate: '2026-12-01',
        endDate: '2026-12-23',
      });

      expect(queryMock).toHaveBeenCalledTimes(1);
      const [sql, params] = queryMock.mock.calls[0];
      expect(sql).toContain('COUNT(DISTINCT n.id)');
      expect(sql).not.toContain('2026-12-01');
      expect(params).toEqual([expect.any(Date), expect.any(Date)]);
      expect(result.totalNotifications).toBe(10);
      expect(result.emailNotifications).toBe(6);
      expect(result.inAppNotifications).toBe(4);
    });

    it('rejects invalid date range', async () => {
      await expect(
        service.getOverview({ startDate: '2026-12-23', endDate: '2026-12-01' }),
      ).rejects.toThrow('startDate must be before or equal to endDate');
    });

    it('rejects range beyond 365 days', async () => {
      await expect(
        service.getOverview({
          startDate: '2025-12-01',
          endDate: '2026-12-23',
        }),
      ).rejects.toThrow('Maximum reporting range is 365 days');
    });

    it('treats invalid dates as errors', async () => {
      await expect(
        service.getOverview({ startDate: 'not-a-date' }),
      ).rejects.toThrow('Invalid startDate');
    });
  });

  describe('getVolumeTrends', () => {
    it('uses DATE_TRUNC with the validated groupBy unit', async () => {
      queryMock.mockResolvedValue([
        { period: new Date('2026-12-01T00:00:00Z'), total_notifications: '5' },
      ]);

      const result = await service.getVolumeTrends({
        groupBy: 'day',
        startDate: '2026-12-01',
        endDate: '2026-12-23',
      });

      expect(queryMock).toHaveBeenCalledTimes(1);
      const [sql] = queryMock.mock.calls[0];
      expect(sql).toContain("DATE_TRUNC('day'");
      expect(result.groupBy).toBe('day');
      expect(result.data[0].totalNotifications).toBe(5);
    });
  });

  describe('getCategoryDistribution', () => {
    it('returns category totals ordered descending', async () => {
      queryMock.mockResolvedValue([
        { category: 'PAYMENT', total: '8' },
        { category: 'ENROLLMENT', total: '2' },
      ]);

      const result = await service.getCategoryDistribution({});

      expect(result).toEqual([
        { category: 'PAYMENT', total: 8 },
        { category: 'ENROLLMENT', total: 2 },
      ]);
    });
  });
});

