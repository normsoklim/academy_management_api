import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';

import { EventsReportService } from './events-report.service.js';
import { AuditLogsService } from '../../audit-logs/audit-logs.service.js';

describe('EventsReportService', () => {
  let service: EventsReportService;
  let dataSource: { query: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    dataSource = { query: vi.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        EventsReportService,
        { provide: DataSource, useValue: dataSource },
        { provide: AuditLogsService, useValue: { record: vi.fn() } },
      ],
    }).compile();

    service = module.get<EventsReportService>(EventsReportService);
  });

  describe('getOverview', () => {
    it('returns event KPIs', async () => {
      dataSource.query.mockResolvedValue([{
        total: '20', draft: '3', published: '12', completed: '4', cancelled: '1',
      }]);

      const result = await service.getOverview({});

      expect(result.totalEvents).toBe(20);
      expect(result.draftEvents).toBe(3);
      expect(result.publishedEvents).toBe(12);
      expect(result.completedEvents).toBe(4);
      expect(result.cancelledEvents).toBe(1);
    });

    it('returns zeros for empty database', async () => {
      dataSource.query.mockResolvedValue([{
        total: '0', draft: '0', published: '0', completed: '0', cancelled: '0',
      }]);

      const result = await service.getOverview({});

      expect(result.totalEvents).toBe(0);
      expect(result.publishedEvents).toBe(0);
    });
  });

  describe('getTrends', () => {
    it('returns monthly event trends', async () => {
      dataSource.query.mockResolvedValue([
        { period: '2026-11', total: '5' },
        { period: '2026-12', total: '8' },
      ]);

      const result = await service.getTrends({ groupBy: 'MONTH' });

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({ period: '2026-11', totalEvents: 5 });
      expect(result[1]).toEqual({ period: '2026-12', totalEvents: 8 });
    });
  });

  describe('getRegistrationOverview', () => {
    it('returns registration KPIs', async () => {
      dataSource.query.mockResolvedValue([{
        total: '150', approved: '100', pending: '20', rejected: '5', cancelled: '10', waitlisted: '15',
      }]);

      const result = await service.getRegistrationOverview({});

      expect(result.totalRegistrations).toBe(150);
      expect(result.approvedRegistrations).toBe(100);
      expect(result.pendingRegistrations).toBe(20);
      expect(result.rejectedRegistrations).toBe(5);
      expect(result.cancelledRegistrations).toBe(10);
      expect(result.waitlistedRegistrations).toBe(15);
    });
  });

  describe('getRegistrationTrends', () => {
    it('returns monthly registration trends', async () => {
      dataSource.query.mockResolvedValue([
        { period: '2026-11', total: '80', approved: '60' },
        { period: '2026-12', total: '120', approved: '90' },
      ]);

      const result = await service.getRegistrationTrends({ groupBy: 'MONTH' });

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        period: '2026-11',
        totalRegistrations: 80,
        approvedRegistrations: 60,
      });
    });
  });

  describe('getCategoryDistribution', () => {
    it('returns category distribution', async () => {
      dataSource.query.mockResolvedValue([
        { category_id: 'c-1', category_name: 'Tech', total_events: '5', total_registrations: '80' },
        { category_id: 'c-2', category_name: 'Arts', total_events: '3', total_registrations: '40' },
      ]);

      const result = await service.getCategoryDistribution({});

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        categoryId: 'c-1',
        categoryName: 'Tech',
        totalEvents: 5,
        totalRegistrations: 80,
      });
    });
  });

  describe('getTypeDistribution', () => {
    it('returns type distribution', async () => {
      dataSource.query.mockResolvedValue([
        { event_type: 'ONSITE', total_events: '10' },
        { event_type: 'ONLINE', total_events: '7' },
      ]);

      const result = await service.getTypeDistribution({});

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({ eventType: 'ONSITE', totalEvents: 10 });
    });
  });

  describe('getPopular', () => {
    it('returns popular events', async () => {
      dataSource.query.mockResolvedValue([
        { event_id: 'e-1', event_title: 'Tech Conf', category_name: 'Tech', total_registrations: '100', approved_registrations: '80' },
        { event_id: 'e-2', event_title: 'Art Expo', category_name: 'Arts', total_registrations: '60', approved_registrations: '45' },
      ]);

      const result = await service.getPopular({});

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        eventId: 'e-1',
        eventTitle: 'Tech Conf',
        categoryName: 'Tech',
        totalRegistrations: 100,
        approvedRegistrations: 80,
      });
    });
  });

  describe('getCapacityUtilization', () => {
    it('returns capacity utilization', async () => {
      dataSource.query.mockResolvedValue([
        { event_id: 'e-1', event_title: 'Tech Conf', capacity: '100', approved_registrations: '80' },
        { event_id: 'e-2', event_title: 'Open Event', capacity: null, approved_registrations: '50' },
      ]);

      const result = await service.getCapacityUtilization({});

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        eventId: 'e-1',
        eventTitle: 'Tech Conf',
        capacity: 100,
        approvedRegistrations: 80,
        utilizationPercentage: 80,
      });
      expect(result[1].capacity).toBeNull();
      expect(result[1].utilizationPercentage).toBeNull();
    });
  });

  describe('getParticipantDistribution', () => {
    it('returns participant breakdown', async () => {
      dataSource.query.mockResolvedValue([
        { participant_type: 'STUDENT', total_registrations: '100', approved_registrations: '80' },
        { participant_type: 'TRAINER', total_registrations: '10', approved_registrations: '8' },
      ]);

      const result = await service.getParticipantDistribution({});

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        participantType: 'STUDENT',
        totalRegistrations: 100,
        approvedRegistrations: 80,
      });
    });
  });

  describe('getPerformance', () => {
    it('returns performance stats', async () => {
      dataSource.query
        .mockResolvedValueOnce([{ total_events: '20' }])
        .mockResolvedValueOnce([{ total_regs: '150', approved: '100' }]);

      const result = await service.getPerformance({});

      expect(result.totalEvents).toBe(20);
      expect(result.totalRegistrations).toBe(150);
      expect(result.averageRegistrationsPerEvent).toBe(7.5);
      expect(result.approvalRate).toBe(67); // round(100/150*100)=67
    });

    it('returns null approval rate when no registrations', async () => {
      dataSource.query
        .mockResolvedValueOnce([{ total_events: '20' }])
        .mockResolvedValueOnce([{ total_regs: '0', approved: '0' }]);

      const result = await service.getPerformance({});

      expect(result.approvalRate).toBeNull();
      expect(result.averageRegistrationsPerEvent).toBe(0);
    });
  });

  describe('getGrowth', () => {
    it('compares two periods', async () => {
      dataSource.query
        .mockResolvedValueOnce([{ total: '12' }])
        .mockResolvedValueOnce([{ total: '8' }]);

      const result = await service.getGrowth({
        startDate: '2026-12-01',
        endDate: '2026-12-22',
      });

      expect(result.currentPeriod).toBe(12);
      expect(result.previousPeriod).toBe(8);
      expect(result.growthPercentage).toBe(50);
    });

    it('returns null growth percentage when previous period is zero', async () => {
      dataSource.query
        .mockResolvedValueOnce([{ total: '5' }])
        .mockResolvedValueOnce([{ total: '0' }]);

      const result = await service.getGrowth({
        startDate: '2026-12-01',
        endDate: '2026-12-22',
      });

      expect(result.growthPercentage).toBeNull();
    });
  });
});
