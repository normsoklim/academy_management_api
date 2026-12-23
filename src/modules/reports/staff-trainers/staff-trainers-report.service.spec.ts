import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';

import { StaffTrainersReportService } from './staff-trainers-report.service.js';
import { AuditLogsService } from '../../audit-logs/audit-logs.service.js';

describe('StaffTrainersReportService', () => {
  let service: StaffTrainersReportService;
  let dataSource: { query: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    dataSource = { query: vi.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        StaffTrainersReportService,
        { provide: DataSource, useValue: dataSource },
        { provide: AuditLogsService, useValue: { record: vi.fn() } },
      ],
    }).compile();

    service = module.get<StaffTrainersReportService>(StaffTrainersReportService);
  });

  describe('getOverview', () => {
    it('returns workforce overview counts', async () => {
      dataSource.query.mockResolvedValue([{
        total_staff: '50',
        active_staff: '40',
        inactive_staff: '10',
        total_trainers: '30',
        active_trainers: '25',
        inactive_trainers: '5',
      }]);

      const result = await service.getOverview({});

      expect(result.totalStaff).toBe(50);
      expect(result.activeStaff).toBe(40);
      expect(result.inactiveStaff).toBe(10);
      expect(result.totalTrainers).toBe(30);
      expect(result.activeTrainers).toBe(25);
      expect(result.inactiveTrainers).toBe(5);
      expect(result.totalWorkforce).toBe(80);
    });

    it('returns zeros for empty database', async () => {
      dataSource.query.mockResolvedValue([{
        total_staff: '0',
        active_staff: '0',
        inactive_staff: '0',
        total_trainers: '0',
        active_trainers: '0',
        inactive_trainers: '0',
      }]);

      const result = await service.getOverview({});

      expect(result.totalWorkforce).toBe(0);
      expect(result.totalStaff).toBe(0);
      expect(result.totalTrainers).toBe(0);
    });
  });

  describe('getStaffOverview', () => {
    it('returns staff overview', async () => {
      dataSource.query.mockResolvedValue([{
        total: '50', active: '40', inactive: '10',
      }]);

      const result = await service.getStaffOverview({});

      expect(result.totalStaff).toBe(50);
      expect(result.activeStaff).toBe(40);
      expect(result.inactiveStaff).toBe(10);
    });
  });

  describe('getTrainerOverview', () => {
    it('returns trainer overview', async () => {
      dataSource.query.mockResolvedValue([{
        total: '30', active: '25', inactive: '5',
      }]);

      const result = await service.getTrainerOverview({});

      expect(result.totalTrainers).toBe(30);
      expect(result.activeTrainers).toBe(25);
      expect(result.inactiveTrainers).toBe(5);
    });
  });

  describe('getDepartmentDistribution', () => {
    it('returns empty array (no departments table)', async () => {
      const result = await service.getDepartmentDistribution({});
      expect(result).toEqual([]);
    });
  });

  describe('getEmploymentStatus', () => {
    it('returns employment status distribution', async () => {
      dataSource.query
        .mockResolvedValueOnce([
          { employment_status: 'active', total_staff: '40' },
          { employment_status: 'inactive', total_staff: '10' },
        ])
        .mockResolvedValueOnce([
          { employment_status: 'active', total_trainers: '25' },
          { employment_status: 'on_leave', total_trainers: '5' },
        ]);

      const result = await service.getEmploymentStatus({});

      expect(result).toHaveLength(3);
      const active = result.find(r => r.employmentStatus === 'active');
      expect(active?.totalStaff).toBe(40);
      expect(active?.totalTrainers).toBe(25);
      const onLeave = result.find(r => r.employmentStatus === 'on_leave');
      expect(onLeave?.totalStaff).toBe(0);
      expect(onLeave?.totalTrainers).toBe(5);
    });
  });

  describe('getTrainerWorkload', () => {
    it('returns trainer workload', async () => {
      dataSource.query.mockResolvedValue([
        {
          trainer_id: 't-1',
          trainer_name: 'John Doe',
          assigned_courses: '3',
          assigned_batches: '5',
        },
        {
          trainer_id: 't-2',
          trainer_name: 'Jane Smith',
          assigned_courses: '2',
          assigned_batches: '4',
        },
      ]);

      const result = await service.getTrainerWorkload({});

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        trainerId: 't-1',
        trainerName: 'John Doe',
        assignedCourses: 3,
        assignedBatches: 5,
        totalAssignments: 8,
      });
      expect(result[1]).toEqual({
        trainerId: 't-2',
        trainerName: 'Jane Smith',
        assignedCourses: 2,
        assignedBatches: 4,
        totalAssignments: 6,
      });
    });
  });

  describe('getTrainerActivity', () => {
    it('returns trainer activity', async () => {
      dataSource.query.mockResolvedValue([
        {
          trainer_id: 't-1',
          trainer_name: 'John Doe',
          completed_sessions: '10',
          upcoming_sessions: '5',
        },
      ]);

      const result = await service.getTrainerActivity({
        startDate: '2026-12-01',
        endDate: '2026-12-22',
      });

      expect(result).toHaveLength(1);
      expect(result[0].trainerId).toBe('t-1');
      expect(result[0].trainerName).toBe('John Doe');
      expect(result[0].completedSessions).toBe(10);
      expect(result[0].upcomingSessions).toBe(5);
    });
  });

  describe('getStaffTrends', () => {
    it('returns staff growth trends', async () => {
      dataSource.query.mockResolvedValue([
        { period: '2026-11', total_staff: '40' },
        { period: '2026-12', total_staff: '50' },
      ]);

      const result = await service.getStaffTrends({ groupBy: 'MONTH' });

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        period: '2026-11',
        totalStaff: 40,
        totalTrainers: 0,
      });
      expect(result[1]).toEqual({
        period: '2026-12',
        totalStaff: 50,
        totalTrainers: 0,
      });
    });
  });

  describe('getTrainerTrends', () => {
    it('returns trainer growth trends', async () => {
      dataSource.query.mockResolvedValue([
        { period: '2026-11', total_trainers: '20' },
        { period: '2026-12', total_trainers: '30' },
      ]);

      const result = await service.getTrainerTrends({ groupBy: 'MONTH' });

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        period: '2026-11',
        totalStaff: 0,
        totalTrainers: 20,
      });
      expect(result[1]).toEqual({
        period: '2026-12',
        totalStaff: 0,
        totalTrainers: 30,
      });
    });
  });

  describe('getGrowth', () => {
    it('compares workforce growth between periods', async () => {
      dataSource.query
        .mockResolvedValueOnce([{ total: '80' }])
        .mockResolvedValueOnce([{ total: '60' }]);

      const result = await service.getGrowth({
        startDate: '2026-12-01',
        endDate: '2026-12-22',
      });

      expect(result.currentPeriod).toBe(80);
      expect(result.previousPeriod).toBe(60);
      expect(result.growthPercentage).toBe(33);
    });

    it('returns null growth percentage when previous period is zero', async () => {
      dataSource.query
        .mockResolvedValueOnce([{ total: '50' }])
        .mockResolvedValueOnce([{ total: '0' }]);

      const result = await service.getGrowth({
        startDate: '2026-12-01',
        endDate: '2026-12-22',
      });

      expect(result.growthPercentage).toBeNull();
    });
  });
});
