import {
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

import { EnrollmentStatus } from '../enums/enrollment-status.enum.js';

/**
 * Query parameters for listing enrollments.
 *
 * `page` and `limit` are strings in the raw query string, so they are
 * transformed to numbers with `Type`. `enrolledFrom`/`enrolledTo` are inclusive
 * calendar dates (`YYYY-MM-DD`) compared against the academy registration time.
 */
export class QueryEnrollmentDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 10;

  @IsOptional()
  @IsString()
  search?: string;

  @IsOptional()
  @IsUUID()
  studentId?: string;

  @IsOptional()
  @IsUUID()
  batchId?: string;

  @IsOptional()
  @IsEnum(EnrollmentStatus)
  status?: EnrollmentStatus;

  @IsOptional()
  @IsDateString()
  enrolledFrom?: string;

  @IsOptional()
  @IsDateString()
  enrolledTo?: string;
}