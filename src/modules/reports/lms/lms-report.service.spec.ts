import { Test, TestingModule } from '@nestjs/testing';
import { DataSource } from 'typeorm';

import { LmsReportService } from './lms-report.service.js';
import { AuditLogsService } from '../../audit-logs/audit-logs.service.js';

describe('LmsReportService', () => {
  let service: LmsReportService;
  let dataSource: { query: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    dataSource = { query: vi.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LmsReportService,
        { provide: DataSource, useValue: dataSource },
        { provide: AuditLogsService, useValue: { record: vi.fn() } },
      ],
    }).compile();

    service = module.get<LmsReportService>(LmsReportService);
  });

  describe('getOverview', () => {
    it('returns LMS overview KPIs', async () => {
      dataSource.query.mockResolvedValue([{
        total_learners: '100',
        active_learners: '80',
        total_learning_modules: '10',
        total_lessons: '50',
        completed_lessons: '300',
        in_progress_lessons: '100',
        average_progress: '65.5',
      }]);

      const result = await service.getOverview({});

      expect(result.totalLearners).toBe(100);
      expect(result.activeLearners).toBe(80);
      expect(result.totalLearningModules).toBe(10);
      expect(result.totalLessons).toBe(50);
      expect(result.completedLessons).toBe(300);
      expect(result.inProgressLessons).toBe(100);
      expect(result.averageProgress).toBe(65.5);
    });

    it('returns zeros for empty database', async () => {
      dataSource.query.mockResolvedValue([{
        total_learners: '0',
        active_learners: '0',
        total_learning_modules: '0',
        total_lessons: '0',
        completed_lessons: '0',
        in_progress_lessons: '0',
        average_progress: '0',
      }]);

      const result = await service.getOverview({});

      expect(result.totalLearners).toBe(0);
      expect(result.completedLessons).toBe(0);
      expect(result.averageProgress).toBe(0);
    });
  });

  describe('getActivityTrends', () => {
    it('returns monthly activity trends', async () => {
      dataSource.query.mockResolvedValue([
        { period: '2026-11', active_learners: '40', completed_lessons: '120' },
        { period: '2026-12', active_learners: '50', completed_lessons: '150' },
      ]);

      const result = await service.getActivityTrends({ groupBy: 'MONTH' });

      expect(result).toHaveLength(2);
      expect(result[0]).toEqual({
        period: '2026-11',
        activeLearners: 40,
        completedLessons: 120,
      });
    });
  });

  describe('getLessonCompletion', () => {
    it('returns lesson completion stats', async () => {
      dataSource.query.mockResolvedValue([{
        total_lessons: '100',
        completed_lessons: '60',
        in_progress_lessons: '20',
        not_started_lessons: '20',
      }]);

      const result = await service.getLessonCompletion({});

      expect(result.totalLessons).toBe(100);
      expect(result.completedLessons).toBe(60);
      expect(result.inProgressLessons).toBe(20);
      expect(result.notStartedLessons).toBe(20);
      expect(result.completionRate).toBe(75); // round(60/80*100)=75
    });

    it('returns zero completion rate when all lessons not started', async () => {
      dataSource.query.mockResolvedValue([{
        total_lessons: '50',
        completed_lessons: '0',
        in_progress_lessons: '0',
        not_started_lessons: '50',
      }]);

      const result = await service.getLessonCompletion({});

      expect(result.completionRate).toBe(0);
    });
  });

  describe('getProgress', () => {
    it('returns overall learning progress', async () => {
      dataSource.query.mockResolvedValue([{
        total_learners: '100',
        average_progress: '70.0',
        completed_learners: '30',
        learners_in_progress: '50',
      }]);

      const result = await service.getProgress({});

      expect(result.totalLearners).toBe(100);
      expect(result.averageProgress).toBe(70);
      expect(result.completedLearners).toBe(30);
      expect(result.learnersInProgress).toBe(50);
    });
  });

  describe('getModulePerformance', () => {
    it('returns module performance', async () => {
      dataSource.query.mockResolvedValue([
        {
          module_id: 'm-1',
          module_name: 'Module 1',
          total_learners: '40',
          completed_lessons: '100',
          total_applicable_lessons: '120',
          average_progress: '83.33',
        },
      ]);

      const result = await service.getModulePerformance({});

      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({
        moduleId: 'm-1',
        moduleName: 'Module 1',
        totalLearners: 40,
        completedLessons: 100,
        totalApplicableLessons: 120,
        averageProgress: 83.33,
      });
    });
  });

  describe('getCoursePerformance', () => {
    it('returns course performance', async () => {
      dataSource.query.mockResolvedValue([
        {
          course_id: 'c-1',
          course_name: 'Web Dev',
          total_learners: '60',
          average_progress: '75.0',
        },
      ]);

      const result = await service.getCoursePerformance({});

      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({
        courseId: 'c-1',
        courseName: 'Web Dev',
        totalLearners: 60,
        averageProgress: 75,
      });
    });
  });

  describe('getBatchPerformance', () => {
    it('returns batch performance', async () => {
      dataSource.query.mockResolvedValue([
        {
          batch_id: 'b-1',
          batch_name: 'BATCH-A',
          total_learners: '25',
          average_progress: '80.0',
        },
      ]);

      const result = await service.getBatchPerformance({});

      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({
        batchId: 'b-1',
        batchName: 'BATCH-A',
        totalLearners: 25,
        averageProgress: 80,
      });
    });
  });

  describe('getStudentProgress', () => {
    it('returns student progress', async () => {
      dataSource.query.mockResolvedValue([
        {
          student_id: 's-1',
          student_name: 'Sok Dara',
          total_applicable_lessons: '20',
          completed_lessons: '15',
          progress_percentage: '75.0',
          last_activity_at: '2026-12-20T10:00:00Z',
        },
      ]);

      const result = await service.getStudentProgress({});

      expect(result).toHaveLength(1);
      expect(result[0].studentId).toBe('s-1');
      expect(result[0].studentName).toBe('Sok Dara');
      expect(result[0].totalApplicableLessons).toBe(20);
      expect(result[0].completedLessons).toBe(15);
      expect(result[0].progressPercentage).toBe(75);
      expect(result[0].lastActivityAt).toBeInstanceOf(Date);
    });
  });

  describe('getVideoEngagement', () => {
    it('returns video engagement stats', async () => {
      dataSource.query
        .mockResolvedValueOnce([{ total_videos: '10' }])
        .mockResolvedValueOnce([{
          total_views: '100',
          completed_views: '60',
          average_watch_percentage: '75.0',
        }]);

      const result = await service.getVideoEngagement({});

      expect(result.totalVideos).toBe(10);
      expect(result.totalViews).toBe(100);
      expect(result.completedViews).toBe(60);
      expect(result.averageWatchPercentage).toBe(75);
    });
  });

  describe('getEngagement', () => {
    it('returns engagement stats', async () => {
      dataSource.query.mockResolvedValue([{
        active_learners: '70',
        inactive_learners: '30',
        average_learning_time_minutes: '120.0',
        last_activity_at: '2026-12-21T09:00:00Z',
      }]);

      const result = await service.getEngagement({});

      expect(result.activeLearners).toBe(70);
      expect(result.inactiveLearners).toBe(30);
      expect(result.averageLearningTimeMinutes).toBe(120);
      expect(result.lastActivityAt).toBeInstanceOf(Date);
    });
  });
});
