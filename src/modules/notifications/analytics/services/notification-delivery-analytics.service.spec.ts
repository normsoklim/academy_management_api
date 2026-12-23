import { DataSource } from 'typeorm';
import { vi } from 'vitest';

import { NotificationDeliveryAnalyticsService } from './notification-delivery-analytics.service.js';

describe('NotificationDeliveryAnalyticsService', () => {
  let service: NotificationDeliveryAnalyticsService;
  let queryMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    queryMock = vi.fn();
    const dataSource = { query: queryMock } as unknown as DataSource;
    service = new NotificationDeliveryAnalyticsService(dataSource);
  });

  describe('getChannelStatistics', () => {
    it('returns per-channel delivery counts with parameterized params', async () => {
      queryMock.mockResolvedValue([
        {
          channel: 'EMAIL',
          total: '100',
          sent: '80',
          delivered: '70',
          failed: '10',
          pending: '10',
          processing: '0',
        },
      ]);

      const result = await service.getChannelStatistics({
        startDate: '2026-12-01',
        endDate: '2026-12-23',
      });

      expect(queryMock).toHaveBeenCalledTimes(1);
      const [sql, params] = queryMock.mock.calls[0];
      expect(sql).toContain('GROUP BY d.channel');
      expect(sql).not.toContain('2026-12-01');
      expect(params).toEqual([expect.any(Date), expect.any(Date)]);
      expect(result).toEqual([
        {
          channel: 'EMAIL',
          total: 100,
          sent: 80,
          delivered: 70,
          failed: 10,
          pending: 10,
          processing: 0,
        },
      ]);
    });
  });

  describe('getDeliveryStatusDistribution', () => {
    it('returns distribution grouped by status', async () => {
      queryMock.mockResolvedValue([
        { status: 'SENT', total: '80' },
        { status: 'FAILED', total: '10' },
      ]);

      const result = await service.getDeliveryStatusDistribution({});

      expect(result).toEqual([
        { status: 'SENT', total: 80 },
        { status: 'FAILED', total: 10 },
      ]);
    });
  });

  describe('getFailureStatistics', () => {
    it('aggregates failures by channel and error', async () => {
      queryMock.mockResolvedValue([
        { channel: 'EMAIL', last_error: 'timeout', total: '5' },
        { channel: 'EMAIL', last_error: null, total: '3' },
        { channel: 'IN_APP', last_error: null, total: '2' },
      ]);

      const result = await service.getFailureStatistics({});

      expect(result.totalFailed).toBe(10);
      expect(result.byChannel).toEqual({ EMAIL: 8, IN_APP: 2 });
      expect(result.byErrorCode).toEqual({ timeout: 5, unknown: 5 });
    });
  });

  describe('getAttemptStatistics', () => {
    it('returns attempt aggregates', async () => {
      queryMock.mockResolvedValue([
        {
          total_attempts: '150',
          success_attempts: '140',
          failed_attempts: '10',
          avg_attempts_per_delivery: '1.5',
        },
      ]);

      const result = await service.getAttemptStatistics({});

      expect(result).toEqual({
        totalAttempts: 150,
        successAttempts: 140,
        failedAttempts: 10,
        averageAttemptsPerDelivery: 1.5,
      });
    });
  });
});

