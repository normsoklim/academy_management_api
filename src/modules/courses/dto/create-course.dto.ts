import {
  IsArray,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  IsUrl,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { CourseLevel } from '../enums/course-level.enum.js';
import { CourseCurrency } from '../enums/course-currency.enum.js';

/**
 * Course creation payload.
 *
 * `courseCode`, `slug`, `status`, `createdBy` and `updatedBy` are deliberately
 * absent: the backend generates or assigns them, so a client can never choose
 * its own identifier or publish a course by creating it.
 */
export class CreateCourseDto {
  @ApiProperty({ description: 'Active course category id' })
  @IsUUID()
  categoryId: string;

  @ApiProperty({ example: 'Full Stack Web Development', maxLength: 200 })
  @IsString()
  @MaxLength(200)
  title: string;

  @ApiPropertyOptional({
    example: 'Learn frontend and backend web development.',
    maxLength: 500,
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  shortDescription?: string;

  @ApiPropertyOptional({
    example:
      'A practical course covering HTML, CSS, JavaScript, React, Node.js, and PostgreSQL.',
  })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({
    type: [String],
    example: ['Understand HTML and CSS', 'Build REST APIs'],
  })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  learningObjectives?: string[];

  @ApiPropertyOptional({ enum: CourseLevel, default: CourseLevel.BEGINNER })
  @IsOptional()
  @IsEnum(CourseLevel)
  level?: CourseLevel;

  @ApiProperty({ example: 120, minimum: 1, maximum: 10000 })
  @IsInt()
  @Min(1)
  @Max(10000)
  durationHours: number;

  @ApiPropertyOptional({
    description:
      'Non-negative amount with up to 2 decimal places. Sent as a string to preserve decimal precision.',
    example: '150.00',
  })
  @IsOptional()
  @IsString()
  @Matches(/^\d{1,10}(\.\d{1,2})?$/, {
    message: 'price must be a non-negative amount with up to 2 decimal places.',
  })
  price?: string;

  @ApiPropertyOptional({ enum: CourseCurrency, default: CourseCurrency.USD })
  @IsOptional()
  @IsEnum(CourseCurrency)
  currency?: CourseCurrency;

  @ApiPropertyOptional({
    example: 'https://example.com/course-thumbnail.jpg',
    maxLength: 2048,
  })
  @IsOptional()
  @IsUrl({ require_protocol: true })
  @MaxLength(2048)
  thumbnailUrl?: string;
}
