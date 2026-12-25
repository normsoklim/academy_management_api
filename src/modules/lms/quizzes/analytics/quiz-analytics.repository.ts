import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

import {
  QuizAnalyticsFilter,
  QuizAnalyticsOverview,
  QuizCourseAnalytics,
} from './interfaces/quiz-analytics-overview.interface.js';
import {
  QuizAttemptAnalyticsPage,
  QuizStudentPerformancePage,
  QuizStudentPerformanceRow,
  StudentPassStatus,
} from './interfaces/quiz-analytics-student.interface.js';
import {
  QuizQuestionAnalyticsPage,
  QuizQuestionAnalyticsRow,
} from './interfaces/quiz-analytics-question.interface.js';
import type {
  QuizAttemptStatus,
} from '../../enums/quiz-attempt-status.enum.js';
import type {
  QuizGradingStatus,
} from '../../common/enums/quiz-grading-status.enum.js';

export interface QuizAttemptAnalyticsQuery extends QuizAnalyticsFilter {
  page: number;
  limit: number;
  studentId?: string;
  status?: string;
  gradingStatus?: string;
  isPublished?: boolean;
}

export interface QuizStudentAnalyticsQuery extends QuizAnalyticsFilter {
  page: number;
  limit: number;
  studentId?: string;
  search?: string;
}

export interface QuizQuestionAnalyticsQuery extends QuizAnalyticsFilter {
  page: number;
  limit: number;
  questionId?: string;
}

export interface QuizCourseAnalyticsQuery extends QuizAnalyticsFilter {
  page: number;
  limit: number;
}

function round2(value: number | null | undefined): number {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) {
    return 0;
  }
  return Number(Number(value).toFixed(2));
}

function toNumber(value: unknown): number {
  if (value === null || value === undefined) {
    return 0;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function toNumberOrNull(value: unknown): number | null {
  if (value === null || value === undefined) {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function toDateOrNull(value: unknown): Date | null {
  if (!value) {
    return null;
  }
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Attempt-level filter shared by every per-quiz query. Dates are half-open
 * (`startedAt >= startDate` and `startedAt < endDateExclusive`) so an inclusive
 * calendar end date can be expressed without losing precision. Cohort filtering
 * uses the batch of the LMS access record that owns the attempt.
 */
const ATTEMPT_FILTER_SQL = `
  LEFT JOIN student_lms_access sla ON sla.id = a.student_lms_access_id
  WHERE a.quiz_id = $1
    AND ($2::timestamptz IS NULL OR a.started_at >= $2::timestamptz)
    AND ($3::timestamptz IS NULL OR a.started_at < $3::timestamptz)
    AND ($4::uuid IS NULL OR sla.batch_id = $4::uuid)
`;

const PERCENTAGE_SQL = `
  CASE
    WHEN a.total_marks > 0 AND a.marks_obtained IS NOT NULL
    THEN (a.marks_obtained / a.total_marks * 100)
    ELSE NULL
  END
`;

/**
 * Groups question snapshots that represent the same question, marks, content,
 * grading keys and grading configuration version. Options are ordered by their
 * ids before hashing so shuffled presentation orders still aggregate together.
 */
const CONTEXT_KEY_SQL = `
  qaq.question_id::text || ':' || coalesce(qaq.marks_snapshot, '0')::text || ':' || md5(
    coalesce(qaq.question_text_snapshot, '') || '|' ||
    coalesce((
      SELECT string_agg(
        (opt->>'optionId') || ':' || coalesce(opt->>'optionText', ''),
        '|' ORDER BY (opt->>'optionId')
      )
      FROM jsonb_array_elements(coalesce(qaq.options_snapshot, '[]'::jsonb)) AS opt
    ), '') || '|' ||
    coalesce((
      SELECT string_agg(value, ',' ORDER BY value)
      FROM jsonb_array_elements_text(
        coalesce(qaq.correct_option_ids_snapshot, '[]'::jsonb)
      ) AS value
    ), '') || '|' ||
    coalesce((
      SELECT string_agg(value, ',' ORDER BY value)
      FROM jsonb_array_elements_text(
        coalesce(qaq.accepted_answers_snapshot, '[]'::jsonb)
      ) AS value
    ), '') || '|' ||
    coalesce(qaq.case_sensitive_snapshot::text, 'false') || '|' ||
    coalesce(qaq.grading_config_version_snapshot, 1)::text
  )
`;

const ANSWERED_SQL = `
  (
    ans.id IS NOT NULL
    AND (
      coalesce(btrim(ans.answer_text), '') <> ''
      OR EXISTS (
        SELECT 1 FROM quiz_attempt_selected_options sel_exist
        WHERE sel_exist.answer_id = ans.id
      )
    )
  )
`;

@Injectable()
export class QuizAnalyticsRepository {
  constructor(private readonly dataSource: DataSource) {}

  private async query<T>(sql: string, params: unknown[]): Promise<T[]> {
    return this.dataSource.query(sql, params) as Promise<T[]>;
  }

  private async countEnrolledStudents(
    courseId: string,
    batchId?: string,
  ): Promise<number> {
    const rows = await this.query<{ count: number | string }>(
      `
        SELECT COUNT(DISTINCT e.student_id)::int AS count
        FROM enrollments e
        INNER JOIN batches b ON b.id = e.batch_id AND b.deleted_at IS NULL
        INNER JOIN students s ON s.id = e.student_id AND s.deleted_at IS NULL
        WHERE b.course_id = $1
          AND e.deleted_at IS NULL
          AND e.status <> 'cancelled'
          AND ($2::uuid IS NULL OR e.batch_id = $2::uuid)
      `,
      [courseId, batchId ?? null],
    );

    return toNumber(rows[0]?.count);
  }

  async getOverview(
    quizId: string,
    courseId: string,
    filter: QuizAnalyticsFilter,
  ): Promise<QuizAnalyticsOverview> {
    const startDate = filter.startDate ?? null;
    const endDateExclusive = filter.endDateExclusive ?? null;
    const batchId = filter.batchId ?? null;

    const [enrolledStudents, aggregateRows, notAttemptedResult] =
      await Promise.all([
        this.countEnrolledStudents(courseId, batchId ?? undefined),
        this.query<Record<string, unknown>>(
          `
            SELECT
              COUNT(*)::int AS total_attempts,
              COUNT(*) FILTER (WHERE a.status <> 'in_progress')::int AS completed_attempts,
              COUNT(*) FILTER (WHERE a.status = 'in_progress')::int AS in_progress_attempts,
              COUNT(*) FILTER (
                WHERE a.status <> 'in_progress'
                  AND a.grading_status IN ('PENDING', 'PARTIALLY_GRADED')
              )::int AS pending_grading_attempts,
              COUNT(*) FILTER (
                WHERE a.is_published = true AND a.status = 'graded'
              )::int AS graded_published_attempts,
              COUNT(DISTINCT a.student_id)::int AS attempted_students,
              COUNT(DISTINCT a.student_id) FILTER (
                WHERE a.status <> 'in_progress'
              )::int AS completed_students,
              COUNT(*) FILTER (
                WHERE a.is_published = true
                  AND a.status = 'graded'
                  AND a.is_passed = true
              )::int AS passed_attempts,
              COUNT(*) FILTER (
                WHERE a.is_published = true
                  AND a.status = 'graded'
                  AND a.is_passed = false
              )::int AS failed_attempts,
              AVG(
                CASE
                  WHEN a.is_published = true
                    AND a.status = 'graded'
                    AND a.total_marks > 0
                    AND a.marks_obtained IS NOT NULL
                  THEN ${PERCENTAGE_SQL}
                END
              )::float AS average_score_percentage,
              MAX(
                CASE
                  WHEN a.is_published = true
                    AND a.status = 'graded'
                    AND a.total_marks > 0
                    AND a.marks_obtained IS NOT NULL
                  THEN ${PERCENTAGE_SQL}
                END
              )::float AS highest_score_percentage,
              MIN(
                CASE
                  WHEN a.is_published = true
                    AND a.status = 'graded'
                    AND a.total_marks > 0
                    AND a.marks_obtained IS NOT NULL
                  THEN ${PERCENTAGE_SQL}
                END
              )::float AS lowest_score_percentage
            FROM quiz_attempts a
            ${ATTEMPT_FILTER_SQL}
          `,
          [quizId, startDate, endDateExclusive, batchId],
        ),
        this.query<{ count: number | string }>(
          `
            WITH enrolled AS (
              SELECT DISTINCT e.student_id
              FROM enrollments e
              INNER JOIN batches b ON b.id = e.batch_id AND b.deleted_at IS NULL
              INNER JOIN students s ON s.id = e.student_id AND s.deleted_at IS NULL
              WHERE b.course_id = $1
                AND e.deleted_at IS NULL
                AND e.status <> 'cancelled'
                AND ($2::uuid IS NULL OR e.batch_id = $2::uuid)
            ),
            attempted AS (
              SELECT DISTINCT a.student_id
              FROM quiz_attempts a
              LEFT JOIN student_lms_access sla ON sla.id = a.student_lms_access_id
              WHERE a.quiz_id = $3
                AND ($4::timestamptz IS NULL OR a.started_at >= $4::timestamptz)
                AND ($5::timestamptz IS NULL OR a.started_at < $5::timestamptz)
                AND ($6::uuid IS NULL OR sla.batch_id = $6::uuid)
            )
            SELECT COUNT(*)::int AS count
            FROM enrolled en
            LEFT JOIN attempted at ON at.student_id = en.student_id
            WHERE at.student_id IS NULL
          `,
          [
            courseId,
            batchId,
            quizId,
            startDate,
            endDateExclusive,
            batchId,
          ],
        ),
      ]);

    const row = aggregateRows[0] ?? {};
    const attemptedStudents = toNumber(row.attempted_students);
    const completedStudents = toNumber(row.completed_students);
    const gradedPublishedAttempts = toNumber(row.graded_published_attempts);
    const passedAttempts = toNumber(row.passed_attempts);
    const failedAttempts = toNumber(row.failed_attempts);
    const notAttemptedStudents = toNumber(notAttemptedResult[0]?.count);

    return {
      quizId,
      courseId,
      enrolledStudents,
      attemptedStudents,
      notAttemptedStudents,
      totalAttempts: toNumber(row.total_attempts),
      completedAttempts: toNumber(row.completed_attempts),
      inProgressAttempts: toNumber(row.in_progress_attempts),
      pendingGradingAttempts: toNumber(row.pending_grading_attempts),
      gradedPublishedAttempts,
      averageScorePercentage: round2(
        toNumberOrNull(row.average_score_percentage),
      ),
      highestScorePercentage: round2(
        toNumberOrNull(row.highest_score_percentage),
      ),
      lowestScorePercentage: round2(
        toNumberOrNull(row.lowest_score_percentage),
      ),
      passRate:
        gradedPublishedAttempts > 0
          ? round2((passedAttempts / gradedPublishedAttempts) * 100)
          : 0,
      failRate:
        gradedPublishedAttempts > 0
          ? round2((failedAttempts / gradedPublishedAttempts) * 100)
          : 0,
      completionRate:
        enrolledStudents > 0
          ? round2(
              Math.min(100, (completedStudents / enrolledStudents) * 100),
            )
          : 0,
    };
  }

  async getStudentPerformance(
    quizId: string,
    courseId: string,
    query: QuizStudentAnalyticsQuery,
  ): Promise<QuizStudentPerformancePage> {
    const search = query.search ? `%${query.search.trim()}%` : null;
    const params = [
      quizId,
      query.startDate ?? null,
      query.endDateExclusive ?? null,
      query.batchId ?? null,
      courseId,
      query.studentId ?? null,
      search,
    ];

    const cte = `
      WITH filtered_attempts AS (
        SELECT
          a.*,
          ${PERCENTAGE_SQL} AS pct
        FROM quiz_attempts a
        ${ATTEMPT_FILTER_SQL}
      ),
      student_universe AS (
        SELECT
          s.id AS student_id,
          s.student_code,
          s.first_name,
          s.last_name,
          s.email
        FROM students s
        WHERE s.deleted_at IS NULL
          AND (
            EXISTS (
              SELECT 1
              FROM enrollments e
              INNER JOIN batches b ON b.id = e.batch_id AND b.deleted_at IS NULL
              WHERE e.student_id = s.id
                AND b.course_id = $5
                AND e.deleted_at IS NULL
                AND e.status <> 'cancelled'
                AND ($4::uuid IS NULL OR e.batch_id = $4::uuid)
            )
            OR EXISTS (
              SELECT 1 FROM filtered_attempts fa
              WHERE fa.student_id = s.id
            )
          )
          AND ($6::uuid IS NULL OR s.id = $6::uuid)
          AND (
            $7::text IS NULL
            OR s.student_code ILIKE $7::text
            OR (s.first_name || ' ' || s.last_name) ILIKE $7::text
            OR coalesce(s.email, '') ILIKE $7::text
          )
      )
    `;

    const [countRows, rows] = await Promise.all([
      this.query<{ count: number | string }>(
        `${cte} SELECT COUNT(*)::int AS count FROM student_universe`,
        params,
      ),
      this.query<Record<string, unknown>>(
        `
          ${cte}
          SELECT
            su.student_id,
            su.student_code,
            su.first_name,
            su.last_name,
            su.email,
            COUNT(fa.id)::int AS total_attempts,
            COUNT(fa.id) FILTER (WHERE fa.status <> 'in_progress')::int AS completed_attempts,
            COUNT(fa.id) FILTER (WHERE fa.status = 'in_progress')::int AS in_progress_attempts,
            COUNT(fa.id) FILTER (
              WHERE fa.is_published = true AND fa.status = 'graded'
            )::int AS graded_published_attempts,
            best.pct::float AS best_score_percentage,
            AVG(fa.pct) FILTER (
              WHERE fa.is_published = true AND fa.status = 'graded'
            )::float AS average_score_percentage,
            best.is_passed AS best_is_passed,
            best.id AS best_published_attempt_id,
            MAX(fa.started_at) AS latest_attempt_at,
            MAX(fa.result_published_at) FILTER (
              WHERE fa.is_published = true
            ) AS latest_published_attempt_at
          FROM student_universe su
          LEFT JOIN filtered_attempts fa ON fa.student_id = su.student_id
          LEFT JOIN LATERAL (
            SELECT fa_best.id, fa_best.is_passed, fa_best.pct
            FROM filtered_attempts fa_best
            WHERE fa_best.student_id = su.student_id
              AND fa_best.is_published = true
              AND fa_best.status = 'graded'
            ORDER BY fa_best.pct DESC NULLS LAST,
              fa_best.submitted_at DESC NULLS LAST,
              fa_best.id
            LIMIT 1
          ) best ON true
          GROUP BY
            su.student_id,
            su.student_code,
            su.first_name,
            su.last_name,
            su.email,
            best.id,
            best.is_passed,
            best.pct
          ORDER BY su.last_name ASC, su.first_name ASC, su.student_id ASC
          LIMIT $8 OFFSET $9
        `,
        [
          ...params,
          query.limit,
          (query.page - 1) * query.limit,
        ],
      ),
    ]);

    const data: QuizStudentPerformanceRow[] = rows.map((row) => {
      const bestAttemptId = (row.best_published_attempt_id as string) ?? null;
      let passStatus: StudentPassStatus = 'NOT_GRADED';
      if (bestAttemptId) {
        passStatus =
          row.best_is_passed === true
            ? 'PASSED'
            : row.best_is_passed === false
              ? 'FAILED'
              : 'NOT_GRADED';
      }

      return {
        studentId: String(row.student_id),
        studentCode: String(row.student_code),
        firstName: String(row.first_name),
        lastName: String(row.last_name),
        email: (row.email as string | null) ?? null,
        totalAttempts: toNumber(row.total_attempts),
        completedAttempts: toNumber(row.completed_attempts),
        inProgressAttempts: toNumber(row.in_progress_attempts),
        gradedPublishedAttempts: toNumber(row.graded_published_attempts),
        bestScorePercentage: toNumberOrNull(row.best_score_percentage),
        averageScorePercentage: toNumberOrNull(
          row.average_score_percentage,
        ),
        passStatus,
        bestPublishedAttemptId: bestAttemptId,
        latestAttemptAt: toDateOrNull(row.latest_attempt_at),
        latestPublishedAttemptAt: toDateOrNull(
          row.latest_published_attempt_at,
        ),
      };
    });

    return { data, total: toNumber(countRows[0]?.count) };
  }

  async getQuestionAnalytics(
    quizId: string,
    query: QuizQuestionAnalyticsQuery,
  ): Promise<QuizQuestionAnalyticsPage> {
    const params = [
      quizId,
      query.startDate ?? null,
      query.endDateExclusive ?? null,
      query.batchId ?? null,
      query.questionId ?? null,
    ];

    const cte = `
      WITH filtered_attempts AS (
        SELECT a.id
        FROM quiz_attempts a
        LEFT JOIN student_lms_access sla ON sla.id = a.student_lms_access_id
        WHERE a.quiz_id = $1
          AND a.status <> 'in_progress'
          AND ($2::timestamptz IS NULL OR a.started_at >= $2::timestamptz)
          AND ($3::timestamptz IS NULL OR a.started_at < $3::timestamptz)
          AND ($4::uuid IS NULL OR sla.batch_id = $4::uuid)
      ),
      snapshots AS (
        SELECT
          qaq.attempt_id,
          qaq.question_id,
          qaq.question_text_snapshot,
          qaq.question_type_snapshot,
          qaq.marks_snapshot,
          qaq.options_snapshot,
          qaq.correct_option_ids_snapshot,
          qaq.accepted_answers_snapshot,
          qaq.case_sensitive_snapshot,
          qaq.grading_config_version_snapshot,
          qaq.display_order,
          ${CONTEXT_KEY_SQL} AS context_key
        FROM quiz_attempt_questions qaq
        INNER JOIN filtered_attempts fa ON fa.id = qaq.attempt_id
        WHERE ($5::uuid IS NULL OR qaq.question_id = $5::uuid)
      )
    `;

    const [countRows, rows] = await Promise.all([
      this.query<{ count: number | string }>(
        `${cte} SELECT COUNT(DISTINCT context_key)::int AS count FROM snapshots`,
        params,
      ),
      this.query<Record<string, unknown>>(
        `
          ${cte}
          SELECT
            s.context_key,
            s.question_id,
            MAX(s.question_text_snapshot) AS question_text,
            MAX(s.question_type_snapshot) AS question_type,
            MAX(s.marks_snapshot) AS marks,
            MIN(s.display_order) AS first_display_order,
            COUNT(*)::int AS total_presented,
            COUNT(ans.id) FILTER (WHERE ${ANSWERED_SQL})::int AS answered_count,
            COUNT(ans.id) FILTER (
              WHERE ${ANSWERED_SQL} AND ans.is_correct = true
            )::int AS correct_count,
            COUNT(ans.id) FILTER (
              WHERE ${ANSWERED_SQL} AND ans.is_correct = false
            )::int AS incorrect_count,
            COUNT(ans.id) FILTER (
              WHERE ${ANSWERED_SQL}
                AND ans.is_correct IS NULL
                AND ans.graded_at IS NULL
            )::int AS pending_grading_count,
            AVG(ans.marks_obtained) FILTER (
              WHERE ans.marks_obtained IS NOT NULL
            )::float AS average_marks
          FROM snapshots s
          LEFT JOIN quiz_answers ans
            ON ans.attempt_id = s.attempt_id
            AND ans.question_id = s.question_id
          GROUP BY s.context_key, s.question_id
          ORDER BY MIN(s.display_order) ASC, s.question_id ASC, s.context_key ASC
          LIMIT $6 OFFSET $7
        `,
        [...params, query.limit, (query.page - 1) * query.limit],
      ),
    ]);

    const contextKeys = rows.map((row) => String(row.context_key));
    const distributionByContext = new Map<
      string,
      QuizQuestionAnalyticsRow['optionDistribution']
    >();

    if (contextKeys.length > 0) {
      const distributionRows = await this.query<{
        context_key: string;
        option_id: string;
        option_text: string;
        selected_count: number | string;
      }>(
        `
          WITH filtered_attempts AS (
            SELECT a.id
            FROM quiz_attempts a
            LEFT JOIN student_lms_access sla ON sla.id = a.student_lms_access_id
            WHERE a.quiz_id = $1
              AND a.status <> 'in_progress'
              AND ($2::timestamptz IS NULL OR a.started_at >= $2::timestamptz)
              AND ($3::timestamptz IS NULL OR a.started_at < $3::timestamptz)
              AND ($4::uuid IS NULL OR sla.batch_id = $4::uuid)
          ),
          snapshot_options AS (
            SELECT
              ${CONTEXT_KEY_SQL} AS context_key,
              qaq.attempt_id,
              qaq.question_id,
              opt->>'optionId' AS option_id,
              opt->>'optionText' AS option_text
            FROM quiz_attempt_questions qaq
            INNER JOIN filtered_attempts fa ON fa.id = qaq.attempt_id
            CROSS JOIN LATERAL jsonb_array_elements(
              coalesce(qaq.options_snapshot, '[]'::jsonb)
            ) AS opt
            WHERE ${CONTEXT_KEY_SQL} = ANY($5::text[])
          )
          SELECT
            so.context_key,
            so.option_id,
            MAX(so.option_text) AS option_text,
            COUNT(DISTINCT so.attempt_id) FILTER (
              WHERE sel.id IS NOT NULL
            )::int AS selected_count
          FROM snapshot_options so
          LEFT JOIN quiz_answers ans
            ON ans.attempt_id = so.attempt_id
            AND ans.question_id = so.question_id
          LEFT JOIN quiz_attempt_selected_options sel
            ON sel.answer_id = ans.id
            AND sel.option_id::text = so.option_id
          GROUP BY so.context_key, so.option_id
          ORDER BY so.context_key ASC, selected_count DESC, so.option_id ASC
        `,
        [
          quizId,
          query.startDate ?? null,
          query.endDateExclusive ?? null,
          query.batchId ?? null,
          contextKeys,
        ],
      );

      for (const row of distributionRows) {
        const list = distributionByContext.get(row.context_key) ?? [];
        list.push({
          optionId: String(row.option_id),
          optionText: String(row.option_text ?? ''),
          selectedCount: toNumber(row.selected_count),
        });
        distributionByContext.set(row.context_key, list);
      }
    }

    const data: QuizQuestionAnalyticsRow[] = rows.map((row) => {
      const answeredCount = toNumber(row.answered_count);
      const totalPresented = toNumber(row.total_presented);
      const correctCount = toNumber(row.correct_count);
      const incorrectCount = toNumber(row.incorrect_count);
      const evaluatedCount = correctCount + incorrectCount;
      const contextKey = String(row.context_key);

      return {
        contextKey,
        questionId: String(row.question_id),
        questionText: String(row.question_text),
        questionType: String(row.question_type),
        marks: toNumber(row.marks),
        totalPresented,
        answeredCount,
        unansweredCount: Math.max(totalPresented - answeredCount, 0),
        correctCount,
        incorrectCount,
        pendingGradingCount: toNumber(row.pending_grading_count),
        accuracyPercentage:
          evaluatedCount > 0
            ? round2((correctCount / evaluatedCount) * 100)
            : 0,
        averageMarks: toNumberOrNull(row.average_marks),
        optionDistribution: distributionByContext.get(contextKey) ?? [],
      };
    });

    return { data, total: toNumber(countRows[0]?.count) };
  }

  async getAttempts(
    quizId: string,
    query: QuizAttemptAnalyticsQuery,
  ): Promise<QuizAttemptAnalyticsPage> {
    const filterParams = [
      quizId,
      query.startDate ?? null,
      query.endDateExclusive ?? null,
      query.batchId ?? null,
      query.studentId ?? null,
      query.status ?? null,
      query.gradingStatus ?? null,
      query.isPublished ?? null,
    ];

    const where = `
      WHERE a.quiz_id = $1
        AND ($2::timestamptz IS NULL OR a.started_at >= $2::timestamptz)
        AND ($3::timestamptz IS NULL OR a.started_at < $3::timestamptz)
        AND ($4::uuid IS NULL OR sla.batch_id = $4::uuid)
        AND ($5::uuid IS NULL OR a.student_id = $5::uuid)
        AND ($6::text IS NULL OR a.status::text = $6::text)
        AND ($7::text IS NULL OR a.grading_status::text = $7::text)
        AND ($8::boolean IS NULL OR a.is_published = $8::boolean)
    `;

    const [countRows, rows] = await Promise.all([
      this.query<{ count: number | string }>(
        `
          SELECT COUNT(*)::int AS count
          FROM quiz_attempts a
          LEFT JOIN student_lms_access sla ON sla.id = a.student_lms_access_id
          ${where}
        `,
        filterParams,
      ),
      this.query<Record<string, unknown>>(
        `
          SELECT
            a.id AS attempt_id,
            a.quiz_id,
            a.student_id,
            s.student_code,
            (s.first_name || ' ' || s.last_name) AS student_name,
            a.attempt_number,
            a.status,
            a.grading_status,
            a.is_published,
            a.started_at,
            a.submitted_at,
            a.expires_at,
            a.result_published_at,
            a.marks_obtained,
            a.total_marks,
            CASE
              WHEN a.total_marks > 0 AND a.marks_obtained IS NOT NULL
              THEN round(
                (a.marks_obtained / a.total_marks * 100)::numeric,
                2
              )::float
              ELSE NULL
            END AS percentage,
            a.is_passed
          FROM quiz_attempts a
          LEFT JOIN students s ON s.id = a.student_id
          LEFT JOIN student_lms_access sla ON sla.id = a.student_lms_access_id
          ${where}
          ORDER BY a.started_at DESC, a.id DESC
          LIMIT $9 OFFSET $10
        `,
        [
          ...filterParams,
          query.limit,
          (query.page - 1) * query.limit,
        ],
      ),
    ]);

    return {
      total: toNumber(countRows[0]?.count),
      data: rows.map((row) => ({
        attemptId: String(row.attempt_id),
        quizId: String(row.quiz_id),
        studentId: String(row.student_id),
        studentCode: String(row.student_code ?? ''),
        studentName: String(row.student_name ?? '').trim(),
        attemptNumber: toNumber(row.attempt_number),
        status: String(row.status) as QuizAttemptStatus,
        gradingStatus: String(row.grading_status) as QuizGradingStatus,
        isPublished: Boolean(row.is_published),
        startedAt: toDateOrNull(row.started_at) ?? new Date(0),
        submittedAt: toDateOrNull(row.submitted_at),
        expiresAt: toDateOrNull(row.expires_at),
        resultPublishedAt: toDateOrNull(row.result_published_at),
        marksObtained:
          row.marks_obtained !== null && row.marks_obtained !== undefined
            ? String(row.marks_obtained)
            : null,
        totalMarks:
          row.total_marks !== null && row.total_marks !== undefined
            ? String(row.total_marks)
            : null,
        percentage: toNumberOrNull(row.percentage),
        isPassed:
          row.is_passed === null || row.is_passed === undefined
            ? null
            : Boolean(row.is_passed),
      })),
    };
  }

  async getCourseAnalytics(
    courseId: string,
    query: QuizCourseAnalyticsQuery,
  ): Promise<QuizCourseAnalytics> {
    const params = [
      courseId,
      query.startDate ?? null,
      query.endDateExclusive ?? null,
      query.batchId ?? null,
    ];

    const filteredCte = `
      WITH filtered_attempts AS (
        SELECT
          a.*,
          ${PERCENTAGE_SQL} AS pct
        FROM quiz_attempts a
        INNER JOIN quizzes q
          ON q.id = a.quiz_id
          AND q.course_id = $1
          AND q.deleted_at IS NULL
        LEFT JOIN student_lms_access sla ON sla.id = a.student_lms_access_id
        WHERE ($2::timestamptz IS NULL OR a.started_at >= $2::timestamptz)
          AND ($3::timestamptz IS NULL OR a.started_at < $3::timestamptz)
          AND ($4::uuid IS NULL OR sla.batch_id = $4::uuid)
      )
    `;

    const enrolledStudents = await this.countEnrolledStudents(
      courseId,
      query.batchId,
    );

    const [
      summaryRows,
      quizCountRows,
      quizRows,
      totalQuizzesRows,
    ] = await Promise.all([
      this.query<Record<string, unknown>>(
        `
          ${filteredCte}
          SELECT
            COUNT(*)::int AS total_attempts,
            COUNT(DISTINCT student_id)::int AS attempted_students,
            COUNT(*) FILTER (WHERE status <> 'in_progress')::int AS completed_attempts,
            COUNT(*) FILTER (WHERE status = 'in_progress')::int AS in_progress_attempts,
            COUNT(*) FILTER (
              WHERE status <> 'in_progress'
                AND grading_status IN ('PENDING', 'PARTIALLY_GRADED')
            )::int AS pending_grading_attempts,
            COUNT(*) FILTER (
              WHERE is_published = true AND status = 'graded'
            )::int AS graded_published_attempts,
            COUNT(DISTINCT student_id) FILTER (
              WHERE status <> 'in_progress'
            )::int AS completed_students,
            COUNT(*) FILTER (
              WHERE is_published = true
                AND status = 'graded'
                AND is_passed = true
            )::int AS passed_attempts,
            COUNT(*) FILTER (
              WHERE is_published = true
                AND status = 'graded'
                AND is_passed = false
            )::int AS failed_attempts,
            AVG(
              CASE
                WHEN is_published = true
                  AND status = 'graded'
                  AND pct IS NOT NULL
                THEN pct
              END
            )::float AS average_score_percentage
          FROM filtered_attempts
        `,
        params,
      ),
      this.query<{ total: number | string; published: number | string }>(
        `
          SELECT
            COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE status = 'published')::int AS published
          FROM quizzes
          WHERE course_id = $1 AND deleted_at IS NULL
        `,
        [courseId],
      ),
      this.query<Record<string, unknown>>(
        `
          ${filteredCte}
          SELECT
            q.id AS quiz_id,
            q.title,
            q.status,
            COUNT(a.id)::int AS total_attempts,
            COUNT(DISTINCT a.student_id)::int AS attempted_students,
            COUNT(a.id) FILTER (WHERE a.status <> 'in_progress')::int AS completed_attempts,
            COUNT(a.id) FILTER (WHERE a.status = 'in_progress')::int AS in_progress_attempts,
            COUNT(a.id) FILTER (
              WHERE a.status <> 'in_progress'
                AND a.grading_status IN ('PENDING', 'PARTIALLY_GRADED')
            )::int AS pending_grading_attempts,
            COUNT(a.id) FILTER (
              WHERE a.is_published = true AND a.status = 'graded'
            )::int AS graded_published_attempts,
            COUNT(a.id) FILTER (
              WHERE a.is_published = true
                AND a.status = 'graded'
                AND a.is_passed = true
            )::int AS passed_attempts,
            COUNT(a.id) FILTER (
              WHERE a.is_published = true
                AND a.status = 'graded'
                AND a.is_passed = false
            )::int AS failed_attempts,
            AVG(
              CASE
                WHEN a.is_published = true
                  AND a.status = 'graded'
                  AND a.pct IS NOT NULL
                THEN a.pct
              END
            )::float AS average_score_percentage
          FROM quizzes q
          LEFT JOIN filtered_attempts a ON a.quiz_id = q.id
          WHERE q.course_id = $1 AND q.deleted_at IS NULL
          GROUP BY q.id, q.title, q.status, q.created_at
          ORDER BY q.created_at DESC, q.id ASC
          LIMIT $5 OFFSET $6
        `,
        [
          ...params,
          query.limit,
          (query.page - 1) * query.limit,
        ],
      ),
      this.query<{ count: number | string }>(
        `
          SELECT COUNT(*)::int AS count
          FROM quizzes
          WHERE course_id = $1 AND deleted_at IS NULL
        `,
        [courseId],
      ),
    ]);

    const summaryRow = summaryRows[0] ?? {};
    const publishedCount = toNumber(summaryRow.graded_published_attempts);
    const passedCount = toNumber(summaryRow.passed_attempts);
    const failedCount = toNumber(summaryRow.failed_attempts);
    const completedStudents = toNumber(summaryRow.completed_students);

    return {
      courseId,
      summary: {
        totalQuizzes: toNumber(quizCountRows[0]?.total),
        publishedQuizzes: toNumber(quizCountRows[0]?.published),
        totalAttempts: toNumber(summaryRow.total_attempts),
        attemptedStudents: toNumber(summaryRow.attempted_students),
        enrolledStudents,
        completedAttempts: toNumber(summaryRow.completed_attempts),
        inProgressAttempts: toNumber(summaryRow.in_progress_attempts),
        pendingGradingAttempts: toNumber(
          summaryRow.pending_grading_attempts,
        ),
        gradedPublishedAttempts: publishedCount,
        averageScorePercentage: round2(
          toNumberOrNull(summaryRow.average_score_percentage),
        ),
        passRate:
          publishedCount > 0
            ? round2((passedCount / publishedCount) * 100)
            : 0,
        failRate:
          publishedCount > 0
            ? round2((failedCount / publishedCount) * 100)
            : 0,
        completionRate:
          enrolledStudents > 0
            ? round2(
                Math.min(100, (completedStudents / enrolledStudents) * 100),
              )
            : 0,
      },
      quizzes: quizRows.map((row) => {
        const gradedPublished = toNumber(row.graded_published_attempts);
        const passed = toNumber(row.passed_attempts);
        const failed = toNumber(row.failed_attempts);
        return {
          quizId: String(row.quiz_id),
          title: String(row.title),
          status: String(row.status),
          totalAttempts: toNumber(row.total_attempts),
          attemptedStudents: toNumber(row.attempted_students),
          completedAttempts: toNumber(row.completed_attempts),
          inProgressAttempts: toNumber(row.in_progress_attempts),
          pendingGradingAttempts: toNumber(row.pending_grading_attempts),
          gradedPublishedAttempts: gradedPublished,
          averageScorePercentage: round2(
            toNumberOrNull(row.average_score_percentage),
          ),
          passRate:
            gradedPublished > 0
              ? round2((passed / gradedPublished) * 100)
              : 0,
          failRate:
            gradedPublished > 0
              ? round2((failed / gradedPublished) * 100)
              : 0,
        };
      }),
      total: toNumber(totalQuizzesRows[0]?.count),
    };
  }
}
