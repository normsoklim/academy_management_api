import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { randomUUID } from 'crypto';

import { Quiz } from '../../entities/quiz.entity.js';
import { Course } from '../../../courses/entities/course.entity.js';
import { LmsAuthorizationService } from '../../authorization/lms-authorization.service.js';
import { AuditLogsService } from '../../../audit-logs/audit-logs.service.js';
import type { AuditRequestInfo } from '../../../../common/request-info.js';

import { QuizAnalyticsRepository } from './quiz-analytics.repository.js';
import { QuizAnalyticsCacheService } from './quiz-analytics-cache.service.js';
import { QuizAnalyticsExportStorageService } from './quiz-analytics-export-storage.service.js';
import {
  QuizAnalyticsFilter,
  QuizAnalyticsOverview,
} from './interfaces/quiz-analytics-overview.interface.js';
import {
  ExportCourseAnalyticsDto,
  ExportQuizAnalyticsDto,
  QuizAnalyticsExportFormat,
  QuizAnalyticsReportType,
} from './dto/export-quiz-analytics.dto.js';
import {
  QuizAnalyticsAttemptsQueryDto,
  QuizAnalyticsFilterDto,
  QuizCourseAnalyticsQueryDto,
  QuizQuestionAnalyticsQueryDto,
  QuizStudentAnalyticsQueryDto,
} from './dto/query-quiz-analytics.dto.js';
import {
  QuizAnalyticsOverviewResponseDto,
  QuizAnalyticsExportResponseDto,
} from './dto/quiz-analytics-response.dto.js';

import { CsvExportGenerator } from '../../../reports/exports/generators/csv-export.generator.js';
import { ExcelExportGenerator } from '../../../reports/exports/generators/excel-export.generator.js';
import type {
  ReportExportColumn,
  ReportExportData,
} from '../../../reports/exports/interfaces/report-export.interface.js';

const ANALYTICS_ENTITY_TYPE = 'QUIZ_ANALYTICS';
const EXPORT_BATCH_SIZE = 500;
const MAX_EXPORT_ROWS = 50_000;
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const DATE_FIELDS = new Set([
  'generatedAt',
  'startedAt',
  'submittedAt',
  'expiresAt',
  'resultPublishedAt',
  'latestAttemptAt',
  'latestPublishedAttemptAt',
]);

function reviveDates<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => reviveDates(item)) as unknown as T;
  }

  if (value && typeof value === 'object') {
    const result: Record<string, unknown> = {};

    for (const [key, nested] of Object.entries(
      value as Record<string, unknown>,
    )) {
      if (
        typeof nested === 'string' &&
        DATE_FIELDS.has(key) &&
        !Number.isNaN(new Date(nested).getTime())
      ) {
        result[key] = new Date(nested);
      } else {
        result[key] = reviveDates(nested);
      }
    }

    return result as T;
  }

  return value;
}

function parseStartDate(value?: string): Date | undefined {
  if (!value) {
    return undefined;
  }

  const date = DATE_ONLY_PATTERN.test(value)
    ? new Date(`${value}T00:00:00.000Z`)
    : new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new BadRequestException('startDate is not a valid date');
  }

  return date;
}

function parseEndDateExclusive(value?: string): Date | undefined {
  if (!value) {
    return undefined;
  }

  if (DATE_ONLY_PATTERN.test(value)) {
    const date = new Date(`${value}T00:00:00.000Z`);

    if (Number.isNaN(date.getTime())) {
      throw new BadRequestException('endDate is not a valid date');
    }

    date.setUTCDate(date.getUTCDate() + 1);
    return date;
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new BadRequestException('endDate is not a valid date');
  }

  // Full timestamps are treated as inclusive.
  return new Date(date.getTime() + 1);
}

@Injectable()
export class QuizAnalyticsService {
  private readonly logger = new Logger(QuizAnalyticsService.name);

  constructor(
    @InjectRepository(Quiz)
    private readonly quizRepository: Repository<Quiz>,
    private readonly repository: QuizAnalyticsRepository,
    private readonly cache: QuizAnalyticsCacheService,
    private readonly exportStorage: QuizAnalyticsExportStorageService,
    private readonly auditLogsService: AuditLogsService,
    private readonly lmsAuthorizationService: LmsAuthorizationService,
  ) {}

  private async assertPermission(
    userId: string,
    permission: string,
  ): Promise<string> {
    const scope = await this.lmsAuthorizationService.getLmsScope(
      userId,
      permission,
    );

    if (!scope) {
      throw new ForbiddenException(
        'You do not have permission to access this analytics resource.',
      );
    }

    return scope;
  }

  private async getQuiz(quizId: string): Promise<Quiz> {
    const quiz = await this.quizRepository.findOne({
      where: { id: quizId },
    });

    if (!quiz) {
      throw new NotFoundException('Quiz not found');
    }

    return quiz;
  }

  private async assertCourseExists(courseId: string): Promise<void> {
    const course = await this.quizRepository.manager.findOne(Course, {
      where: { id: courseId },
    });

    if (!course) {
      throw new NotFoundException('Course not found');
    }
  }

  private normalizeFilter(input: {
    startDate?: string;
    endDate?: string;
    batchId?: string;
  }): QuizAnalyticsFilter {
    const startDate = parseStartDate(input.startDate);
    const endDateExclusive = parseEndDateExclusive(input.endDate);

    if (
      startDate &&
      endDateExclusive &&
      startDate.getTime() >= endDateExclusive.getTime()
    ) {
      throw new BadRequestException(
        'startDate must be earlier than endDate',
      );
    }

    return {
      startDate,
      endDateExclusive,
      batchId: input.batchId,
    };
  }

  private buildFilterMetadata(
    input: Record<string, unknown>,
    filter: QuizAnalyticsFilter,
  ): Record<string, unknown> {
    return {
      startDate: filter.startDate?.toISOString() ?? null,
      endDateExclusive: filter.endDateExclusive?.toISOString() ?? null,
      batchId: filter.batchId ?? null,
      studentId: (input.studentId as string | undefined) ?? null,
      questionId: (input.questionId as string | undefined) ?? null,
      search: (input.search as string | undefined) ?? null,
      status: (input.status as string | undefined) ?? null,
      gradingStatus: (input.gradingStatus as string | undefined) ?? null,
      isPublished:
        input.isPublished === undefined ? null : Boolean(input.isPublished),
      page: (input.page as number | undefined) ?? 1,
      limit: (input.limit as number | undefined) ?? 20,
    };
  }

  private pagination(page: number, limit: number, total: number) {
    return {
      page,
      limit,
      total,
      totalPages: total === 0 ? 0 : Math.ceil(total / limit),
    };
  }

  private async audit(
    userId: string,
    action: string,
    entityId: string,
    description: string,
    metadata: Record<string, unknown>,
    requestInfo?: AuditRequestInfo,
  ): Promise<void> {
    try {
      await this.auditLogsService.record({
        actorUserId: userId,
        action,
        entityType: ANALYTICS_ENTITY_TYPE,
        entityId,
        description,
        metadata,
        ipAddress: requestInfo?.ipAddress ?? null,
        userAgent: requestInfo?.userAgent ?? null,
        requestId: requestInfo?.requestId ?? null,
      });
    } catch (error) {
      // An audit failure must not prevent an authorized analytics view, but
      // log it with entity identifiers only (never analytics contents).
      this.logger.warn(
        `Failed to record ${action} for ${entityId}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  async getOverview(
    quizId: string,
    userId: string,
    dto: QuizAnalyticsFilterDto,
    requestInfo?: AuditRequestInfo,
  ): Promise<QuizAnalyticsOverviewResponseDto> {
    const scope = await this.assertPermission(
      userId,
      'quiz.analytics.read',
    );
    const quiz = await this.getQuiz(quizId);
    await this.lmsAuthorizationService.requireCourseAccess(
      userId,
      quiz.courseId,
    );

    const filter = this.normalizeFilter(dto);
    const metadata = this.buildFilterMetadata(
      dto as unknown as Record<string, unknown>,
      filter,
    );
    const cacheKey = this.cache.buildQuizKey(
      quizId,
      'overview',
      userId,
      scope,
      { ...filter, ...metadata },
    );

    let response = reviveDates(
      await this.cache.get<QuizAnalyticsOverviewResponseDto>(cacheKey),
    );

    if (!response) {
      const overview: QuizAnalyticsOverview =
        await this.repository.getOverview(
          quizId,
          quiz.courseId,
          filter,
        );

      response = {
        ...overview,
        filters: metadata,
        generatedAt: new Date(),
        policy: {
          bestAttemptForPassStatus: true,
          unpublishedResultsExcluded: true,
          inProgressNotFailed: true,
        },
      };

      await this.cache.set(cacheKey, response);
    }

    await this.audit(
      userId,
      'QUIZ_ANALYTICS_VIEWED',
      quizId,
      'Quiz analytics overview viewed.',
      {
        quizId,
        courseId: quiz.courseId,
        report: 'overview',
        filters: metadata,
      },
      requestInfo,
    );

    return response;
  }

  async getStudentPerformance(
    quizId: string,
    userId: string,
    dto: QuizStudentAnalyticsQueryDto,
    requestInfo?: AuditRequestInfo,
  ) {
    const scope = await this.assertPermission(
      userId,
      'quiz.analytics.student.read',
    );
    const quiz = await this.getQuiz(quizId);
    await this.lmsAuthorizationService.requireCourseAccess(
      userId,
      quiz.courseId,
    );

    const filter = this.normalizeFilter(dto);
    const page = dto.page ?? 1;
    const limit = dto.limit ?? 20;
    const metadata = this.buildFilterMetadata(
      dto as unknown as Record<string, unknown>,
      { ...filter },
    );
    metadata.page = page;
    metadata.limit = limit;

    const cacheKey = this.cache.buildQuizKey(
      quizId,
      'students',
      userId,
      scope,
      { filter, page, limit, ...metadata },
    );

    let response = reviveDates(
      await this.cache.get<Record<string, unknown>>(cacheKey),
    );

    if (!response) {
      const result = await this.repository.getStudentPerformance(quizId, quiz.courseId, {
        ...filter,
        page,
        limit,
        studentId: dto.studentId,
        search: dto.search,
      });

      response = {
        quizId,
        filters: metadata,
        generatedAt: new Date(),
        policy: {
          bestPublishedAttemptForPassStatus: true,
          publishedScoresOnly: true,
          inProgressNotFailed: true,
        },
        data: result.data,
        pagination: this.pagination(page, limit, result.total),
      };

      await this.cache.set(cacheKey, response);
    }

    await this.audit(
      userId,
      'QUIZ_STUDENT_PERFORMANCE_VIEWED',
      quizId,
      'Quiz student performance analytics viewed.',
      {
        quizId,
        courseId: quiz.courseId,
        report: 'students',
        filters: metadata,
      },
      requestInfo,
    );

    return response;
  }

  async getQuestionAnalytics(
    quizId: string,
    userId: string,
    dto: QuizQuestionAnalyticsQueryDto,
    requestInfo?: AuditRequestInfo,
  ) {
    const scope = await this.assertPermission(
      userId,
      'quiz.analytics.question.read',
    );
    const quiz = await this.getQuiz(quizId);
    await this.lmsAuthorizationService.requireCourseAccess(
      userId,
      quiz.courseId,
    );

    const filter = this.normalizeFilter(dto);
    const page = dto.page ?? 1;
    const limit = dto.limit ?? 20;
    const metadata = this.buildFilterMetadata(
      dto as unknown as Record<string, unknown>,
      filter,
    );
    metadata.page = page;
    metadata.limit = limit;

    const cacheKey = this.cache.buildQuizKey(
      quizId,
      'questions',
      userId,
      scope,
      { filter, page, limit, questionId: dto.questionId ?? null, ...metadata },
    );

    let response = reviveDates(
      await this.cache.get<Record<string, unknown>>(cacheKey),
    );

    if (!response) {
      const result = await this.repository.getQuestionAnalytics(quizId, {
        ...filter,
        page,
        limit,
        questionId: dto.questionId,
      });

      response = {
        quizId,
        filters: metadata,
        generatedAt: new Date(),
        data: result.data,
        pagination: this.pagination(page, limit, result.total),
      };

      await this.cache.set(cacheKey, response);
    }

    await this.audit(
      userId,
      'QUIZ_QUESTION_ANALYTICS_VIEWED',
      quizId,
      'Quiz question analytics viewed.',
      {
        quizId,
        courseId: quiz.courseId,
        report: 'questions',
        filters: metadata,
      },
      requestInfo,
    );

    return response;
  }

  async getAttempts(
    quizId: string,
    userId: string,
    dto: QuizAnalyticsAttemptsQueryDto,
    requestInfo?: AuditRequestInfo,
  ) {
    const scope = await this.assertPermission(
      userId,
      'quiz.analytics.read',
    );
    const quiz = await this.getQuiz(quizId);
    await this.lmsAuthorizationService.requireCourseAccess(
      userId,
      quiz.courseId,
    );

    const filter = this.normalizeFilter(dto);
    const page = dto.page ?? 1;
    const limit = dto.limit ?? 20;
    const metadata = this.buildFilterMetadata(
      dto as unknown as Record<string, unknown>,
      filter,
    );
    metadata.page = page;
    metadata.limit = limit;

    const cacheKey = this.cache.buildQuizKey(
      quizId,
      'attempts',
      userId,
      scope,
      {
        filter,
        page,
        limit,
        studentId: dto.studentId ?? null,
        status: dto.status ?? null,
        gradingStatus: dto.gradingStatus ?? null,
        isPublished: dto.isPublished ?? null,
        ...metadata,
      },
    );

    let response = reviveDates(
      await this.cache.get<Record<string, unknown>>(cacheKey),
    );

    if (!response) {
      const result = await this.repository.getAttempts(quizId, {
        ...filter,
        page,
        limit,
        studentId: dto.studentId,
        status: dto.status,
        gradingStatus: dto.gradingStatus,
        isPublished: dto.isPublished,
      });

      response = {
        quizId,
        filters: metadata,
        generatedAt: new Date(),
        data: result.data,
        pagination: this.pagination(page, limit, result.total),
      };

      await this.cache.set(cacheKey, response);
    }

    await this.audit(
      userId,
      'QUIZ_ANALYTICS_VIEWED',
      quizId,
      'Quiz attempt analytics viewed.',
      {
        quizId,
        courseId: quiz.courseId,
        report: 'attempts',
        filters: metadata,
      },
      requestInfo,
    );

    return response;
  }

  async getCourseAnalytics(
    courseId: string,
    userId: string,
    dto: QuizCourseAnalyticsQueryDto,
    requestInfo?: AuditRequestInfo,
  ) {
    const scope = await this.assertPermission(
      userId,
      'quiz.analytics.course.read',
    );
    await this.assertCourseExists(courseId);
    await this.lmsAuthorizationService.requireCourseAccess(
      userId,
      courseId,
    );

    const filter = this.normalizeFilter(dto);
    const page = dto.page ?? 1;
    const limit = dto.limit ?? 20;
    const metadata = this.buildFilterMetadata(
      dto as unknown as Record<string, unknown>,
      filter,
    );
    metadata.page = page;
    metadata.limit = limit;

    const cacheKey = this.cache.buildCourseKey(
      courseId,
      userId,
      scope,
      { filter, page, limit, ...metadata },
    );

    let response = reviveDates(
      await this.cache.get<Record<string, unknown>>(cacheKey),
    );

    if (!response) {
      const result = await this.repository.getCourseAnalytics(courseId, {
        ...filter,
        page,
        limit,
      });

      response = {
        courseId,
        filters: metadata,
        generatedAt: new Date(),
        summary: result.summary,
        quizzes: result.quizzes,
        pagination: this.pagination(page, limit, result.total),
      };

      await this.cache.set(cacheKey, response);
    }

    await this.audit(
      userId,
      'QUIZ_ANALYTICS_VIEWED',
      courseId,
      'Quiz course analytics viewed.',
      {
        courseId,
        report: 'course',
        filters: metadata,
      },
      requestInfo,
    );

    return response;
  }

  private async exportRowsForReport(
    quizId: string,
    courseId: string,
    reportType: QuizAnalyticsReportType,
    filter: QuizAnalyticsFilter,
    dto: ExportQuizAnalyticsDto,
  ): Promise<{
    title: string;
    columns: ReportExportColumn[];
    rows: Record<string, unknown>[];
    summary?: Record<string, string | number>;
  }> {
    const pageFilter = {
      ...filter,
      studentId: dto.studentId,
      questionId: dto.questionId,
      status: dto.status,
      gradingStatus: dto.gradingStatus,
      isPublished: dto.isPublished,
    };

    switch (reportType) {
      case QuizAnalyticsReportType.OVERVIEW: {
        const overview = await this.repository.getOverview(
          quizId,
          courseId,
          filter,
        );
        const entries: Array<[string, number]> = [
          ['enrolledStudents', overview.enrolledStudents],
          ['attemptedStudents', overview.attemptedStudents],
          ['notAttemptedStudents', overview.notAttemptedStudents],
          ['totalAttempts', overview.totalAttempts],
          ['completedAttempts', overview.completedAttempts],
          ['inProgressAttempts', overview.inProgressAttempts],
          ['pendingGradingAttempts', overview.pendingGradingAttempts],
          ['gradedPublishedAttempts', overview.gradedPublishedAttempts],
          ['averageScorePercentage', overview.averageScorePercentage],
          ['highestScorePercentage', overview.highestScorePercentage],
          ['lowestScorePercentage', overview.lowestScorePercentage],
          ['passRate', overview.passRate],
          ['failRate', overview.failRate],
          ['completionRate', overview.completionRate],
        ];

        return {
          title: 'Quiz Analytics Overview',
          columns: [
            { header: 'Metric', key: 'metric', width: 32 },
            { header: 'Value', key: 'value', width: 18 },
          ],
          rows: entries.map(([metric, value]) => ({ metric, value })),
        };
      }

      case QuizAnalyticsReportType.STUDENTS: {
        const rows: Record<string, unknown>[] = [];
        let page = 1;

        while (rows.length < MAX_EXPORT_ROWS) {
          const result = await this.repository.getStudentPerformance(
            quizId,
            courseId,
            {
              ...pageFilter,
              page,
              limit: EXPORT_BATCH_SIZE,
            },
          );

          rows.push(
            ...result.data.map((row) => ({
              studentCode: row.studentCode,
              studentName: `${row.firstName} ${row.lastName}`.trim(),
              email: row.email ?? '',
              totalAttempts: row.totalAttempts,
              completedAttempts: row.completedAttempts,
              inProgressAttempts: row.inProgressAttempts,
              gradedPublishedAttempts: row.gradedPublishedAttempts,
              bestScorePercentage: row.bestScorePercentage ?? '',
              averageScorePercentage: row.averageScorePercentage ?? '',
              passStatus: row.passStatus,
              latestAttemptAt: row.latestAttemptAt?.toISOString() ?? '',
              latestPublishedAttemptAt:
                row.latestPublishedAttemptAt?.toISOString() ?? '',
            })),
          );

          if (rows.length >= result.total || result.data.length < EXPORT_BATCH_SIZE) {
            break;
          }
          page += 1;
        }

        return {
          title: 'Quiz Student Performance',
          columns: [
            { header: 'Student Code', key: 'studentCode', width: 18 },
            { header: 'Student Name', key: 'studentName', width: 28 },
            { header: 'Email', key: 'email', width: 30 },
            { header: 'Total Attempts', key: 'totalAttempts', width: 14 },
            { header: 'Completed Attempts', key: 'completedAttempts', width: 18 },
            { header: 'In Progress Attempts', key: 'inProgressAttempts', width: 18 },
            { header: 'Published Graded Attempts', key: 'gradedPublishedAttempts', width: 22 },
            { header: 'Best Score %', key: 'bestScorePercentage', width: 14 },
            { header: 'Average Score %', key: 'averageScorePercentage', width: 16 },
            { header: 'Pass Status', key: 'passStatus', width: 14 },
            { header: 'Latest Attempt At', key: 'latestAttemptAt', width: 24 },
            { header: 'Latest Published At', key: 'latestPublishedAttemptAt', width: 24 },
          ],
          rows: rows.slice(0, MAX_EXPORT_ROWS),
        };
      }

      case QuizAnalyticsReportType.QUESTIONS: {
        const rows: Record<string, unknown>[] = [];
        let page = 1;

        while (rows.length < MAX_EXPORT_ROWS) {
          const result = await this.repository.getQuestionAnalytics(quizId, {
            ...pageFilter,
            page,
            limit: EXPORT_BATCH_SIZE,
          });

          rows.push(
            ...result.data.map((row) => ({
              questionId: row.questionId,
              questionText: row.questionText,
              questionType: row.questionType,
              marks: row.marks,
              totalPresented: row.totalPresented,
              answeredCount: row.answeredCount,
              unansweredCount: row.unansweredCount,
              correctCount: row.correctCount,
              incorrectCount: row.incorrectCount,
              pendingGradingCount: row.pendingGradingCount,
              accuracyPercentage: row.accuracyPercentage,
              averageMarks: row.averageMarks ?? '',
            })),
          );

          if (rows.length >= result.total || result.data.length < EXPORT_BATCH_SIZE) {
            break;
          }
          page += 1;
        }

        return {
          title: 'Quiz Question Analytics',
          columns: [
            { header: 'Question ID', key: 'questionId', width: 38 },
            { header: 'Question', key: 'questionText', width: 50 },
            { header: 'Type', key: 'questionType', width: 16 },
            { header: 'Marks', key: 'marks', width: 10 },
            { header: 'Presented', key: 'totalPresented', width: 12 },
            { header: 'Answered', key: 'answeredCount', width: 12 },
            { header: 'Unanswered', key: 'unansweredCount', width: 12 },
            { header: 'Correct', key: 'correctCount', width: 10 },
            { header: 'Incorrect', key: 'incorrectCount', width: 10 },
            { header: 'Pending Grading', key: 'pendingGradingCount', width: 16 },
            { header: 'Accuracy %', key: 'accuracyPercentage', width: 12 },
            { header: 'Average Marks', key: 'averageMarks', width: 14 },
          ],
          rows: rows.slice(0, MAX_EXPORT_ROWS),
        };
      }

      case QuizAnalyticsReportType.ATTEMPTS: {
        const rows: Record<string, unknown>[] = [];
        let page = 1;

        while (rows.length < MAX_EXPORT_ROWS) {
          const result = await this.repository.getAttempts(quizId, {
            ...pageFilter,
            page,
            limit: EXPORT_BATCH_SIZE,
          });

          rows.push(
            ...result.data.map((row) => ({
              attemptId: row.attemptId,
              studentCode: row.studentCode,
              studentName: row.studentName,
              attemptNumber: row.attemptNumber,
              status: row.status,
              gradingStatus: row.gradingStatus,
              isPublished: row.isPublished,
              startedAt: row.startedAt.toISOString(),
              submittedAt: row.submittedAt?.toISOString() ?? '',
              resultPublishedAt: row.resultPublishedAt?.toISOString() ?? '',
              marksObtained: row.marksObtained ?? '',
              totalMarks: row.totalMarks ?? '',
              percentage: row.percentage ?? '',
              isPassed: row.isPassed ?? '',
            })),
          );

          if (rows.length >= result.total || result.data.length < EXPORT_BATCH_SIZE) {
            break;
          }
          page += 1;
        }

        return {
          title: 'Quiz Attempt Analytics',
          columns: [
            { header: 'Attempt ID', key: 'attemptId', width: 38 },
            { header: 'Student Code', key: 'studentCode', width: 18 },
            { header: 'Student Name', key: 'studentName', width: 28 },
            { header: 'Attempt #', key: 'attemptNumber', width: 10 },
            { header: 'Status', key: 'status', width: 14 },
            { header: 'Grading Status', key: 'gradingStatus', width: 18 },
            { header: 'Published', key: 'isPublished', width: 10 },
            { header: 'Started At', key: 'startedAt', width: 24 },
            { header: 'Submitted At', key: 'submittedAt', width: 24 },
            { header: 'Result Published At', key: 'resultPublishedAt', width: 24 },
            { header: 'Marks Obtained', key: 'marksObtained', width: 14 },
            { header: 'Total Marks', key: 'totalMarks', width: 14 },
            { header: 'Percentage', key: 'percentage', width: 12 },
            { header: 'Passed', key: 'isPassed', width: 10 },
          ],
          rows: rows.slice(0, MAX_EXPORT_ROWS),
        };
      }

      case QuizAnalyticsReportType.COURSE:
      default:
        throw new BadRequestException('Unsupported export report type');
    }
  }

  private async generateExport(
    title: string,
    filters: Record<string, unknown>,
    columns: ReportExportColumn[],
    rows: Record<string, unknown>[],
    summary: Record<string, string | number> | undefined,
    format: QuizAnalyticsExportFormat,
    filenamePrefix: string,
    entityKey: string,
  ): Promise<QuizAnalyticsExportResponseDto> {
    const data: ReportExportData = {
      title,
      // The quiz export uses the existing report generators; `lms` keeps the
      // file contract aligned with the LMS report export family.
      reportKey: 'lms' as ReportExportData['reportKey'],
      generatedAt: new Date(),
      filters,
      columns,
      rows,
      summary,
    };

    const resolvedFormat =
      format === QuizAnalyticsExportFormat.XLSX
        ? QuizAnalyticsExportFormat.XLSX
        : QuizAnalyticsExportFormat.CSV;

    const buffer =
      resolvedFormat === QuizAnalyticsExportFormat.XLSX
        ? await new ExcelExportGenerator().generate(data)
        : new CsvExportGenerator().generate(data);

    const extension =
      resolvedFormat === QuizAnalyticsExportFormat.XLSX ? 'xlsx' : 'csv';
    const contentType =
      resolvedFormat === QuizAnalyticsExportFormat.XLSX
        ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        : 'text/csv; charset=utf-8';
    const safePrefix = filenamePrefix.replace(/[^a-zA-Z0-9_-]/g, '_');
    const filename = `${safePrefix}-${Date.now()}.${extension}`;
    const storageKey = `quiz-analytics/${entityKey}/${randomUUID()}.${extension}`;

    const signed = await this.exportStorage.uploadAndSign(
      storageKey,
      buffer,
      contentType,
      filename,
    );

    if (signed) {
      return {
        background: false,
        filename,
        format: resolvedFormat,
        contentType,
        rowCount: rows.length,
        downloadUrl: signed.downloadUrl,
        expiresAt: signed.expiresAt,
      };
    }

    return {
      background: false,
      filename,
      format: resolvedFormat,
      contentType,
      rowCount: rows.length,
      contentBase64: buffer.toString('base64'),
    };
  }

  async exportQuizAnalytics(
    quizId: string,
    userId: string,
    dto: ExportQuizAnalyticsDto,
    requestInfo?: AuditRequestInfo,
  ): Promise<QuizAnalyticsExportResponseDto> {
    await this.assertPermission(userId, 'quiz.analytics.export');
    const quiz = await this.getQuiz(quizId);
    await this.lmsAuthorizationService.requireCourseAccess(
      userId,
      quiz.courseId,
    );

    const reportType =
      dto.reportType ?? dto.report ?? QuizAnalyticsReportType.OVERVIEW;

    if (reportType === QuizAnalyticsReportType.COURSE) {
      throw new BadRequestException(
        'Use the course analytics export endpoint for course reports',
      );
    }

    const reportPermission =
      reportType === QuizAnalyticsReportType.STUDENTS
        ? 'quiz.analytics.student.read'
        : reportType === QuizAnalyticsReportType.QUESTIONS
          ? 'quiz.analytics.question.read'
          : 'quiz.analytics.read';

    await this.assertPermission(userId, reportPermission);

    const filter = this.normalizeFilter(dto);
    const metadata = this.buildFilterMetadata(
      dto as unknown as Record<string, unknown>,
      filter,
    );
    const report = await this.exportRowsForReport(
      quizId,
      quiz.courseId,
      reportType,
      filter,
      dto,
    );

    const result = await this.generateExport(
      report.title,
      metadata,
      report.columns,
      report.rows,
      report.summary,
      dto.format ?? QuizAnalyticsExportFormat.CSV,
      `quiz-${quizId}-${reportType}`,
      `quiz/${quizId}`,
    );

    await this.audit(
      userId,
      'QUIZ_ANALYTICS_EXPORTED',
      quizId,
      `Quiz analytics exported (${reportType}).`,
      {
        quizId,
        courseId: quiz.courseId,
        reportType,
        format: result.format,
        rowCount: result.rowCount,
        background: result.background,
        filters: metadata,
      },
      requestInfo,
    );

    return result;
  }

  async exportCourseAnalytics(
    courseId: string,
    userId: string,
    dto: ExportCourseAnalyticsDto,
    requestInfo?: AuditRequestInfo,
  ): Promise<QuizAnalyticsExportResponseDto> {
    await this.assertPermission(userId, 'quiz.analytics.export');
    await this.assertPermission(userId, 'quiz.analytics.course.read');
    await this.assertCourseExists(courseId);
    await this.lmsAuthorizationService.requireCourseAccess(
      userId,
      courseId,
    );

    const filter = this.normalizeFilter(dto);
    const metadata = this.buildFilterMetadata(
      dto as unknown as Record<string, unknown>,
      filter,
    );

    const rows: Record<string, unknown>[] = [];
    let page = 1;
    let summary: Record<string, string | number> | undefined;

    while (rows.length < MAX_EXPORT_ROWS) {
      const result = await this.repository.getCourseAnalytics(courseId, {
        ...filter,
        page,
        limit: EXPORT_BATCH_SIZE,
      });

      if (!summary) {
        summary = {
          totalQuizzes: result.summary.totalQuizzes,
          publishedQuizzes: result.summary.publishedQuizzes,
          totalAttempts: result.summary.totalAttempts,
          attemptedStudents: result.summary.attemptedStudents,
          enrolledStudents: result.summary.enrolledStudents,
          averageScorePercentage: result.summary.averageScorePercentage,
          passRate: result.summary.passRate,
          failRate: result.summary.failRate,
          completionRate: result.summary.completionRate,
        };
      }

      rows.push(
        ...result.quizzes.map((row) => ({
          quizId: row.quizId,
          title: row.title,
          status: row.status,
          totalAttempts: row.totalAttempts,
          attemptedStudents: row.attemptedStudents,
          completedAttempts: row.completedAttempts,
          inProgressAttempts: row.inProgressAttempts,
          pendingGradingAttempts: row.pendingGradingAttempts,
          gradedPublishedAttempts: row.gradedPublishedAttempts,
          averageScorePercentage: row.averageScorePercentage,
          passRate: row.passRate,
          failRate: row.failRate,
        })),
      );

      if (
        rows.length >= result.total ||
        result.quizzes.length < EXPORT_BATCH_SIZE
      ) {
        break;
      }
      page += 1;
    }

    const result = await this.generateExport(
      'Quiz Course Analytics',
      metadata,
      [
        { header: 'Quiz ID', key: 'quizId', width: 38 },
        { header: 'Title', key: 'title', width: 34 },
        { header: 'Status', key: 'status', width: 12 },
        { header: 'Total Attempts', key: 'totalAttempts', width: 14 },
        { header: 'Attempted Students', key: 'attemptedStudents', width: 18 },
        { header: 'Completed Attempts', key: 'completedAttempts', width: 18 },
        { header: 'In Progress', key: 'inProgressAttempts', width: 14 },
        { header: 'Pending Grading', key: 'pendingGradingAttempts', width: 16 },
        { header: 'Published Graded', key: 'gradedPublishedAttempts', width: 18 },
        { header: 'Avg Score %', key: 'averageScorePercentage', width: 14 },
        { header: 'Pass Rate %', key: 'passRate', width: 14 },
        { header: 'Fail Rate %', key: 'failRate', width: 14 },
      ],
      rows.slice(0, MAX_EXPORT_ROWS),
      summary,
      dto.format ?? QuizAnalyticsExportFormat.CSV,
      `course-${courseId}-quiz-analytics`,
      `course/${courseId}`,
    );

    await this.audit(
      userId,
      'QUIZ_ANALYTICS_EXPORTED',
      courseId,
      'Course quiz analytics exported.',
      {
        courseId,
        reportType: QuizAnalyticsReportType.COURSE,
        format: result.format,
        rowCount: result.rowCount,
        background: result.background,
        filters: metadata,
      },
      requestInfo,
    );

    return result;
  }
}
