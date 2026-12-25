import { Type, Transform } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import { QuizAttemptStatus } from '../../../enums/quiz-attempt-status.enum.js';
import { QuizGradingStatus } from '../../../common/enums/quiz-grading-status.enum.js';

/**
 * Shared filters for quiz analytics. Dates are inclusive and interpreted in
 * the server's UTC clock. Cohort filtering is done through `batchId`.
 */
export class QuizAnalyticsFilterDto {
  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;

  @IsOptional()
  @IsUUID()
  batchId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}

export class QuizStudentAnalyticsQueryDto extends QuizAnalyticsFilterDto {
  @IsOptional()
  @IsUUID()
  studentId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  search?: string;
}

export class QuizQuestionAnalyticsQueryDto extends QuizAnalyticsFilterDto {
  @IsOptional()
  @IsUUID()
  questionId?: string;
}

export class QuizAnalyticsAttemptsQueryDto extends QuizAnalyticsFilterDto {
  @IsOptional()
  @IsUUID()
  studentId?: string;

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

export class QuizCourseAnalyticsQueryDto extends QuizAnalyticsFilterDto {}
