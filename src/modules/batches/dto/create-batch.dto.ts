import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import { CourseCurrency } from '../../courses/enums/course-currency.enum.js';

/**
 * Batch creation payload.
 *
 * `batchCode`, `status`, `createdBy` and `updatedBy` are deliberately absent:
 * the backend generates the code, starts the batch as `draft`, and attributes
 * the row to the authenticated user. A client can never publish a batch by
 * creating it or choose its own identifier.
 */
export class CreateBatchDto {
  @ApiProperty({ description: 'Published course id' })
  @IsUUID()
  courseId: string;

  @ApiProperty({ example: 'Full Stack Web Development - Batch A', maxLength: 150 })
  @IsString()
  @MaxLength(150)
  name: string;

  @ApiPropertyOptional({
    example: 'Weekend full-stack development class.',
  })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ example: '2027-01-10' })
  @IsDateString()
  startDate: string;

  @ApiProperty({ example: '2027-04-10' })
  @IsDateString()
  endDate: string;

  @ApiProperty({ example: '2026-12-20' })
  @IsDateString()
  enrollmentStartDate: string;

  @ApiProperty({ example: '2027-01-09' })
  @IsDateString()
  enrollmentEndDate: string;

  @ApiProperty({ example: 25, minimum: 1, maximum: 10000 })
  @IsInt()
  @Min(1)
  @Max(10000)
  capacity: number;

  @ApiPropertyOptional({
    description:
      'Batch-specific price. When omitted, the course standard price is used. Sent as a string to preserve decimal precision.',
    example: '150.00',
  })
  @IsOptional()
  @Matches(/^\d{1,10}(\.\d{1,2})?$/, {
    message: 'price must be a non-negative amount with up to 2 decimal places.',
  })
  price?: string;

  @ApiPropertyOptional({
    enum: CourseCurrency,
    description: 'Defaults to the course currency when omitted.',
  })
  @IsOptional()
  @IsEnum(CourseCurrency)
  currency?: CourseCurrency;
}