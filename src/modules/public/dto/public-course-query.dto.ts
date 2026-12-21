import { Transform, Type } from 'class-transformer';
import {
  IsEnum,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import { CourseLevel } from '../../courses/enums/course-level.enum.js';
import { LearningMode } from '../../courses/dto/public-course-query.dto.js';

/**
 * Query parameters for browsing the public course catalog.
 *
 * Only published, non-deleted courses are returned. Draft, archived, or
 * soft-deleted records are never exposed through this endpoint.
 *
 * Notes on field names:
 * - `level` maps to `Course.level` (CourseLevel enum).
 * - `learningMode` maps to `Course.learningMode` (LearningMode enum). The
 *   task reference calls this `mode`, but the actual entity column is
 *   `learningMode`, so the filter is enabled under that name.
 */
export class PublicCourseQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  search?: string;

  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @IsOptional()
  @IsEnum(CourseLevel)
  level?: CourseLevel;

  @IsOptional()
  @IsEnum(LearningMode)
  learningMode?: LearningMode;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit = 10;

  @IsOptional()
  @IsIn(['newest', 'name'])
  sort: 'newest' | 'name' = 'newest';
}
