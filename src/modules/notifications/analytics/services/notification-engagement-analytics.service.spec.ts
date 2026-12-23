import { DataSource } from 'typeorm';
import { vi } from 'vitest';

import { NotificationEngagementAnalyticsService } from './notification-engagement-analytics.service.js';

describe('NotificationEngagementAnalyticsService', () => {
  let service: NotificationEngagementAnalyticsService;
  let queryMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    queryMock = vi.fn();
    const dataSource = { query: queryMock } as unknown as DataSource;
    service = new NotificationEngagementAnalyticsService(dataSource);
  });

  describe('getEngagement', () => {
    it('returns in-app read/unread counts and rate', async () => {
      queryMock.mockResolvedValue([
        { total_in_app: '100', read_count: '60', unread_count: '40' },
      ]);

      const result = await service.getEngagement({});

      expect(result).toEqual({
        totalInApp: 100,
        readCount: 60,
        unreadCount: 40,
        readRate: 60,
      });
    });

    it('returns zero rate when no in-app deliveries', async () => {
      queryMock.mockResolvedValue([
        { total_in_app: '0', read_count: '0', unread_count: '0' },
      ]);

      const result = await service.getEngagement({});

      expect(result.readRate).toBe(0);
    });
  });

  describe('getScheduleStatistics', () => {
    it('aggregates schedule statuses', async () => {
      queryMock.mockResolvedValue([
        { status: 'COMPLETED', total: '50' },
        { status: 'PENDING', total: '10' },
        { status: 'FAILED', total: '5' },
      ]);

      const result = await service.getScheduleStatistics({});

      expect(result).toEqual({
        totalScheduled: 65,
        pendingScheduled: 10,
        processingScheduled: 0,
        completedScheduled: 50,
        failedScheduled: 5,
        cancelledScheduled: 0,
      });
    });
  });

  describe('getAutomationRuleStatistics', () => {
    it('aggregates active/inactive rules', async () => {
      queryMock.mockResolvedValue([
        { is_active: true, total: '3' },
        { is_active: false, total: '2' },
      ]);

      const result = await service.getAutomationRuleStatistics();

      expect(result).toEqual({
        totalRules: 5,
        activeRules: 3,
        inactiveRules: 2,
      });
    });
  });
});

