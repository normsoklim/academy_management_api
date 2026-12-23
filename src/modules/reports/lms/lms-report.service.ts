import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import {
  LmsReportFilterDto,
  LmsGroupBy,
} from './dto/lms-report-filter.dto.js';
import {
  LmsOverview,
  LmsActivityTrend,
  LmsLessonCompletion,
  LmsProgressReport,
  LmsModulePerformance,
  LmsCoursePerformance,
  LmsBatchPerformance,
  LmsStudentProgress,
  LmsVideoEngagement,
  LmsEngagementReport,
} from './interfaces/lms-report.interface.js';

const ACTIVE_ACCESS = `
  sla.status = 'active'
  AND sla.revoked_at IS NULL
  AND sla.deleted_at IS NULL
`;

const GROUP_BY_FORMAT = (groupBy: LmsGroupBy): string => {
  switch (groupBy) {
    case 'DAY':
      return "'YYYY-MM-DD'";
    case 'WEEK':
      return "'IYYY-IW'";
    default:
      return "'YYYY-MM'";
  }
};

@Injectable()
export class LmsReportService {
  constructor(private readonly dataSource: DataSource) {}

  async getOverview(filters: LmsReportFilterDto): Promise<LmsOverview> {
    const [row] = await this.dataSource.query<{
      total_learners: string;
      active_learners: string;
      total_learning_modules: string;
      total_lessons: string;
      completed_lessons: string;
      in_progress_lessons: string;
      average_progress: string;
    }[]>(
      `
      SELECT
        COUNT(DISTINCT sla.student_id)::int AS total_learners,
        COUNT(DISTINCT sla.student_id) FILTER (
          WHERE lp.last_accessed_at IS NOT NULL
        )::int AS active_learners,
        (
          SELECT COUNT(*)::int
          FROM learning_modules lm
          WHERE lm.status = 'published' AND lm.deleted_at IS NULL
        ) AS total_learning_modules,
        (
          SELECT COUNT(*)::int
          FROM lessons l
          WHERE l.status = 'published' AND l.deleted_at IS NULL
        ) AS total_lessons,
        COUNT(*) FILTER (WHERE lp.status = 'completed')::int AS completed_lessons,
        COUNT(*) FILTER (WHERE lp.status = 'in_progress')::int AS in_progress_lessons,
        COALESCE(AVG(lp.progress_percent)::numeric, 0) AS average_progress
      FROM student_lms_access sla
      LEFT JOIN lesson_progress lp
        ON lp.student_lms_access_id = sla.id AND lp.deleted_at IS NULL
      WHERE ${ACTIVE_ACCESS}
        AND ($1::uuid IS NULL OR sla.batch_id = $1)
        AND ($2::uuid IS NULL OR sla.student_id = $2)
        AND ($3::date IS NULL OR lp.last_accessed_at >= $3::date)
        AND ($4::date IS NULL OR lp.last_accessed_at < ($4::date + INTERVAL '1 day'))
    `,
      [
        filters.batchId ?? null,
        filters.studentId ?? null,
        filters.startDate ?? null,
        filters.endDate ?? null,
      ],
    );

    return {
      totalLearners: Number(row?.total_learners ?? 0),
      activeLearners: Number(row?.active_learners ?? 0),
      totalLearningModules: Number(row?.total_learning_modules ?? 0),
      totalLessons: Number(row?.total_lessons ?? 0),
      completedLessons: Number(row?.completed_lessons ?? 0),
      inProgressLessons: Number(row?.in_progress_lessons ?? 0),
      averageProgress: Number(row?.average_progress ?? 0),
    };
  }

  async getActivityTrends(
    filters: LmsReportFilterDto,
  ): Promise<LmsActivityTrend[]> {
    const format = GROUP_BY_FORMAT(filters.groupBy ?? 'MONTH');
    const rows = await this.dataSource.query<{
      period: string;
      active_learners: string;
      completed_lessons: string;
    }[]>(
      `
      SELECT
        to_char(timezone('Asia/Phnom_Penh', lp.last_accessed_at), ${format})
          AS period,
        COUNT(DISTINCT lp.student_lms_access_id)::int AS active_learners,
        COUNT(*) FILTER (WHERE lp.status = 'completed')::int AS completed_lessons
      FROM lesson_progress lp
      JOIN student_lms_access sla
        ON sla.id = lp.student_lms_access_id
        AND ${ACTIVE_ACCESS}
      WHERE lp.deleted_at IS NULL
        AND lp.last_accessed_at IS NOT NULL
        AND ($1::date IS NULL OR lp.last_accessed_at >= $1::date)
        AND ($2::date IS NULL OR lp.last_accessed_at < ($2::date + INTERVAL '1 day'))
        AND ($3::uuid IS NULL OR sla.batch_id = $3)
        AND ($4::uuid IS NULL OR sla.student_id = $4)
      GROUP BY period
      ORDER BY period
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.batchId ?? null,
        filters.studentId ?? null,
      ],
    );

    return rows.map((row) => ({
      period: row.period,
      activeLearners: Number(row.active_learners ?? 0),
      completedLessons: Number(row.completed_lessons ?? 0),
    }));
  }

  async getLessonCompletion(
    filters: LmsReportFilterDto,
  ): Promise<LmsLessonCompletion> {
    const [row] = await this.dataSource.query<{
      total_lessons: string;
      completed_lessons: string;
      in_progress_lessons: string;
      not_started_lessons: string;
    }[]>(
      `
      SELECT
        COUNT(DISTINCT lp.lesson_id)::int AS total_lessons,
        COUNT(*) FILTER (WHERE lp.status = 'completed')::int AS completed_lessons,
        COUNT(*) FILTER (WHERE lp.status = 'in_progress')::int AS in_progress_lessons,
        COUNT(*) FILTER (WHERE lp.status = 'not_started')::int AS not_started_lessons
      FROM lesson_progress lp
      JOIN student_lms_access sla
        ON sla.id = lp.student_lms_access_id
        AND ${ACTIVE_ACCESS}
      JOIN lessons l ON l.id = lp.lesson_id
        AND l.status = 'published' AND l.deleted_at IS NULL
      WHERE lp.deleted_at IS NULL
        AND ($1::date IS NULL OR lp.last_accessed_at >= $1::date)
        AND ($2::date IS NULL OR lp.last_accessed_at < ($2::date + INTERVAL '1 day'))
        AND ($3::uuid IS NULL OR sla.batch_id = $3)
        AND ($4::uuid IS NULL OR sla.student_id = $4)
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.batchId ?? null,
        filters.studentId ?? null,
      ],
    );

    const total = Number(row?.total_lessons ?? 0);
    const completed = Number(row?.completed_lessons ?? 0);
    const inProgress = Number(row?.in_progress_lessons ?? 0);
    const notStarted = Number(row?.not_started_lessons ?? 0);
    const eligible = total - notStarted;
    const completionRate = eligible > 0 ? Math.round((completed / eligible) * 100) : 0;

    return {
      totalLessons: total,
      completedLessons: completed,
      inProgressLessons: inProgress,
      notStartedLessons: notStarted,
      completionRate,
    };
  }

  async getProgress(filters: LmsReportFilterDto): Promise<LmsProgressReport> {
    const [row] = await this.dataSource.query<{
      total_learners: string;
      average_progress: string;
      completed_learners: string;
      learners_in_progress: string;
    }[]>(
      `
      SELECT
        COUNT(DISTINCT sla.student_id)::int AS total_learners,
        COALESCE(AVG(lp.progress_percent)::numeric, 0) AS average_progress,
        COUNT(DISTINCT sla.student_id) FILTER (
          WHERE lp.progress_percent >= 100
        )::int AS completed_learners,
        COUNT(DISTINCT sla.student_id) FILTER (
          WHERE lp.progress_percent > 0 AND lp.progress_percent < 100
        )::int AS learners_in_progress
      FROM student_lms_access sla
      LEFT JOIN lesson_progress lp
        ON lp.student_lms_access_id = sla.id AND lp.deleted_at IS NULL
      WHERE ${ACTIVE_ACCESS}
        AND ($3::date IS NULL OR lp.last_accessed_at >= $3::date)
        AND ($4::date IS NULL OR lp.last_accessed_at < ($4::date + INTERVAL '1 day'))
        AND ($1::uuid IS NULL OR sla.batch_id = $1)
        AND ($2::uuid IS NULL OR sla.student_id = $2)
    `,
      [
        filters.batchId ?? null,
        filters.studentId ?? null,
        filters.startDate ?? null,
        filters.endDate ?? null,
      ],
    );

    return {
      totalLearners: Number(row?.total_learners ?? 0),
      averageProgress: Number(row?.average_progress ?? 0),
      completedLearners: Number(row?.completed_learners ?? 0),
      learnersInProgress: Number(row?.learners_in_progress ?? 0),
    };
  }

  async getModulePerformance(
    filters: LmsReportFilterDto,
  ): Promise<LmsModulePerformance[]> {
    const rows = await this.dataSource.query<{
      module_id: string;
      module_name: string;
      total_learners: string;
      completed_lessons: string;
      total_applicable_lessons: string;
      average_progress: string;
    }[]>(
      `
      SELECT
        lm.id AS module_id,
        lm.title AS module_name,
        COUNT(DISTINCT sla.student_id)::int AS total_learners,
        COUNT(*) FILTER (WHERE lp.status = 'completed')::int AS completed_lessons,
        COUNT(DISTINCT lp.lesson_id)::int AS total_applicable_lessons,
        COALESCE(AVG(lp.progress_percent)::numeric, 0) AS average_progress
      FROM learning_modules lm
      JOIN lessons l ON l.module_id = lm.id
        AND l.status = 'published' AND l.deleted_at IS NULL
      JOIN lesson_progress lp ON lp.lesson_id = l.id AND lp.deleted_at IS NULL
      JOIN student_lms_access sla
        ON sla.id = lp.student_lms_access_id
        AND ${ACTIVE_ACCESS}
      WHERE lm.deleted_at IS NULL
        AND ($1::uuid IS NULL OR lm.course_id = $1)
        AND ($2::uuid IS NULL OR sla.batch_id = $2)
        AND ($3::uuid IS NULL OR sla.student_id = $3)
      GROUP BY lm.id, lm.title
      ORDER BY average_progress DESC
    `,
      [
        filters.courseId ?? null,
        filters.batchId ?? null,
        filters.studentId ?? null,
      ],
    );

    return rows.map((row) => ({
      moduleId: row.module_id,
      moduleName: row.module_name,
      totalLearners: Number(row.total_learners ?? 0),
      completedLessons: Number(row.completed_lessons ?? 0),
      totalApplicableLessons: Number(row.total_applicable_lessons ?? 0),
      averageProgress: Number(row.average_progress ?? 0),
    }));
  }

  async getCoursePerformance(
    filters: LmsReportFilterDto,
  ): Promise<LmsCoursePerformance[]> {
    const rows = await this.dataSource.query<{
      course_id: string;
      course_name: string;
      total_learners: string;
      average_progress: string;
    }[]>(
      `
      SELECT
        c.id AS course_id,
        c.title AS course_name,
        COUNT(DISTINCT sla.student_id)::int AS total_learners,
        COALESCE(AVG(lp.progress_percent)::numeric, 0) AS average_progress
      FROM courses c
      JOIN learning_modules lm ON lm.course_id = c.id
        AND lm.deleted_at IS NULL
      JOIN lessons l ON l.module_id = lm.id
        AND l.status = 'published' AND l.deleted_at IS NULL
      JOIN lesson_progress lp ON lp.lesson_id = l.id AND lp.deleted_at IS NULL
      JOIN student_lms_access sla
        ON sla.id = lp.student_lms_access_id
        AND ${ACTIVE_ACCESS}
      WHERE c.deleted_at IS NULL
        AND ($1::uuid IS NULL OR c.id = $1)
        AND ($2::uuid IS NULL OR sla.batch_id = $2)
        AND ($3::uuid IS NULL OR sla.student_id = $3)
      GROUP BY c.id, c.title
      ORDER BY average_progress DESC
    `,
      [filters.courseId ?? null, filters.batchId ?? null, filters.studentId ?? null],
    );

    return rows.map((row) => ({
      courseId: row.course_id,
      courseName: row.course_name,
      totalLearners: Number(row.total_learners ?? 0),
      averageProgress: Number(row.average_progress ?? 0),
    }));
  }

  async getBatchPerformance(
    filters: LmsReportFilterDto,
  ): Promise<LmsBatchPerformance[]> {
    const rows = await this.dataSource.query<{
      batch_id: string;
      batch_name: string;
      total_learners: string;
      average_progress: string;
    }[]>(
      `
      SELECT
        b.id AS batch_id,
        b.batch_code AS batch_name,
        COUNT(DISTINCT sla.student_id)::int AS total_learners,
        COALESCE(AVG(lp.progress_percent)::numeric, 0) AS average_progress
      FROM batches b
      JOIN student_lms_access sla
        ON sla.batch_id = b.id AND ${ACTIVE_ACCESS}
      LEFT JOIN lesson_progress lp
        ON lp.student_lms_access_id = sla.id AND lp.deleted_at IS NULL
      WHERE b.deleted_at IS NULL
        AND ($1::uuid IS NULL OR b.course_id = $1)
        AND ($2::uuid IS NULL OR sla.student_id = $2)
      GROUP BY b.id, b.batch_code
      ORDER BY average_progress DESC
    `,
      [filters.courseId ?? null, filters.studentId ?? null],
    );

    return rows.map((row) => ({
      batchId: row.batch_id,
      batchName: row.batch_name,
      totalLearners: Number(row.total_learners ?? 0),
      averageProgress: Number(row.average_progress ?? 0),
    }));
  }

  async getStudentProgress(
    filters: LmsReportFilterDto,
  ): Promise<LmsStudentProgress[]> {
    const rows = await this.dataSource.query<{
      student_id: string;
      student_name: string;
      total_applicable_lessons: string;
      completed_lessons: string;
      progress_percentage: string;
      last_activity_at: string;
    }[]>(
      `
      SELECT
        s.id AS student_id,
        (s.first_name || ' ' || s.last_name) AS student_name,
        COUNT(DISTINCT lp.lesson_id)::int AS total_applicable_lessons,
        COUNT(*) FILTER (WHERE lp.status = 'completed')::int AS completed_lessons,
        COALESCE(AVG(lp.progress_percent)::numeric, 0) AS progress_percentage,
        MAX(lp.last_accessed_at) AS last_activity_at
      FROM students s
      JOIN student_lms_access sla
        ON sla.student_id = s.id AND ${ACTIVE_ACCESS}
      JOIN lesson_progress lp
        ON lp.student_lms_access_id = sla.id AND lp.deleted_at IS NULL
      JOIN lessons l ON l.id = lp.lesson_id
        AND l.status = 'published' AND l.deleted_at IS NULL
      WHERE s.deleted_at IS NULL
        AND ($1::uuid IS NULL OR sla.batch_id = $1)
        AND ($2::uuid IS NULL OR s.id = $2)
        AND ($3::date IS NULL OR lp.last_accessed_at >= $3::date)
        AND ($4::date IS NULL OR lp.last_accessed_at < ($4::date + INTERVAL '1 day'))
      GROUP BY s.id, s.first_name, s.last_name
      ORDER BY progress_percentage DESC
    `,
      [
        filters.batchId ?? null,
        filters.studentId ?? null,
        filters.startDate ?? null,
        filters.endDate ?? null,
      ],
    );

    return rows.map((row) => ({
      studentId: row.student_id,
      studentName: row.student_name,
      totalApplicableLessons: Number(row.total_applicable_lessons ?? 0),
      completedLessons: Number(row.completed_lessons ?? 0),
      progressPercentage: Number(row.progress_percentage ?? 0),
      lastActivityAt:
        row.last_activity_at !== null && row.last_activity_at !== undefined
          ? new Date(row.last_activity_at)
          : null,
    }));
  }

  async getVideoEngagement(
    filters: LmsReportFilterDto,
  ): Promise<LmsVideoEngagement> {
    const [videoRow] = await this.dataSource.query<{ total_videos: string }[]>(
      `
      SELECT COUNT(*)::int AS total_videos
      FROM lesson_videos
      WHERE is_active = TRUE AND deleted_at IS NULL
    `,
    );

    const [engagementRow] = await this.dataSource.query<{
      total_views: string;
      completed_views: string;
      average_watch_percentage: string;
    }[]>(
      `
      SELECT
        COUNT(*) FILTER (WHERE lp.video_watched_seconds > 0)::int AS total_views,
        COUNT(*) FILTER (
          WHERE lp.video_duration_seconds IS NOT NULL
            AND lp.duration_seconds IS NOT NULL
            AND lp.video_watched_seconds >= lp.video_duration_seconds
        )::int AS completed_views,
        COALESCE(
          AVG(
            CASE
              WHEN lp.video_duration_seconds > 0
              THEN (lp.video_watched_seconds::numeric / lp.video_duration_seconds) * 100
            END
          ),
          0
        ) AS average_watch_percentage
      FROM lesson_progress lp
      JOIN student_lms_access sla
        ON sla.id = lp.student_lms_access_id
        AND ${ACTIVE_ACCESS}
      WHERE lp.deleted_at IS NULL
        AND ($1::date IS NULL OR lp.last_accessed_at >= $1::date)
        AND ($2::date IS NULL OR lp.last_accessed_at < ($2::date + INTERVAL '1 day'))
        AND ($3::uuid IS NULL OR sla.batch_id = $3)
        AND ($4::uuid IS NULL OR sla.student_id = $4)
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.batchId ?? null,
        filters.studentId ?? null,
      ],
    );

    return {
      totalVideos: Number(videoRow?.total_videos ?? 0),
      totalViews: Number(engagementRow?.total_views ?? 0),
      completedViews: Number(engagementRow?.completed_views ?? 0),
      averageWatchPercentage: Number(
        engagementRow?.average_watch_percentage ?? 0,
      ),
    };
  }

  async getEngagement(filters: LmsReportFilterDto): Promise<LmsEngagementReport> {
    const [row] = await this.dataSource.query<{
      active_learners: string;
      inactive_learners: string;
      average_learning_time_minutes: string;
      last_activity_at: string;
    }[]>(
      `
      SELECT
        COUNT(DISTINCT sla.student_id) FILTER (
          WHERE lp.last_accessed_at IS NOT NULL
        )::int AS active_learners,
        COUNT(DISTINCT sla.student_id) FILTER (
          WHERE lp.last_accessed_at IS NULL
        )::int AS inactive_learners,
        COALESCE(AVG(lp.video_watched_seconds) / 60.0, NULL) AS average_learning_time_minutes,
        MAX(lp.last_accessed_at) AS last_activity_at
      FROM student_lms_access sla
      LEFT JOIN lesson_progress lp
        ON lp.student_lms_access_id = sla.id AND lp.deleted_at IS NULL
      WHERE ${ACTIVE_ACCESS}
        AND ($1::date IS NULL OR lp.last_accessed_at >= $1::date)
        AND ($2::date IS NULL OR lp.last_accessed_at < ($2::date + INTERVAL '1 day'))
        AND ($3::uuid IS NULL OR sla.batch_id = $3)
        AND ($4::uuid IS NULL OR sla.student_id = $4)
    `,
      [
        filters.startDate ?? null,
        filters.endDate ?? null,
        filters.batchId ?? null,
        filters.studentId ?? null,
      ],
    );

    return {
      activeLearners: Number(row?.active_learners ?? 0),
      inactiveLearners: Number(row?.inactive_learners ?? 0),
      averageLearningTimeMinutes:
        row?.average_learning_time_minutes !== null &&
        row?.average_learning_time_minutes !== undefined
          ? Number(row.average_learning_time_minutes)
          : null,
      lastActivityAt:
        row?.last_activity_at !== null &&
        row?.last_activity_at !== undefined
          ? new Date(row.last_activity_at)
          : null,
    };
  }
}
