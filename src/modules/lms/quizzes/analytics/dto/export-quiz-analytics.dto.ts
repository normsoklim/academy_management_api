import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsUUID,
} from 'class-validator';
import { Transform } from 'class-transformer';

import { QuizAnalyticsFilterDto } from './query-quiz-analytics.dto.js';
import { QuizAttemptStatus } from '../../../enums/quiz-attempt-status.enum.js';
import { QuizGradingStatus } from '../../../common/enums/quiz-grading-status.enum.js';

export enum QuizAnalyticsExportFormat {
  CSV = 'csv',
  XLSX = 'xlsx',
}

export enum QuizAnalyticsReportType {
  OVERVIEW = 'overview',
  STUDENTS = 'students',
  QUESTIONS = 'questions',
  ATTEMPTS = 'attempts',
  COURSE = 'course',
}

export class ExportQuizAnalyticsDto extends QuizAnalyticsFilterDto {
  @IsOptional()
  @IsEnum(QuizAnalyticsExportFormat)
  format?: QuizAnalyticsExportFormat;

  @IsOptional()
  @IsEnum(QuizAnalyticsReportType)
  reportType?: QuizAnalyticsReportType;

  /**
   * Backwards-compatible alias for `reportType`.
   */
  @IsOptional()
  @IsEnum(QuizAnalyticsReportType)
  report?: QuizAnalyticsReportType;

  @IsOptional()
  @IsUUID()
  studentId?: string;

  @IsOptional()
  @IsUUID()
  questionId?: string;

  @IsOptional()
  @IsEnum(QuizAttemptStatus)
  status?: QuizAttemptStatus;

  @IsOptional()
  @IsEnum(QuizGradingStatus)
  gradingStatus?: QuizGradingStatus;

  @IsOptional()
  @Transform(({ value }) => {
    if (value === true || value === 'true') return true;
    if (value === false || value === 'false') return false;
    return value;
  })
  @IsBoolean()
  isPublished?: boolean;
}

export class ExportCourseAnalyticsDto extends QuizAnalyticsFilterDto {
  @IsOptional()
  @IsEnum(QuizAnalyticsExportFormat)
  format?: QuizAnalyticsExportFormat;
}

export class ExportQuizAnalyticsQueryDto extends ExportQuizAnalyticsDto {}
