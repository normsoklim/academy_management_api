import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';

import { IsValidDateRange } from '../../common/decorators/is-valid-date-range.decorator.js';

export type EventGroupBy = 'DAY' | 'WEEK' | 'MONTH';

export class EventReportFilterDto {
  @ApiPropertyOptional({ description: 'Inclusive start date (ISO 8601)' })
  @IsOptional()
  @IsDateString()
  @IsValidDateRange()
  startDate?: string;

  @ApiPropertyOptional({ description: 'Inclusive end date (ISO 8601)' })
  @IsOptional()
  @IsDateString()
  @IsValidDateRange()
  endDate?: string;

  @ApiPropertyOptional({ description: 'Filter by category UUID' })
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({
    enum: ['ONSITE', 'ONLINE', 'HYBRID'],
    description: 'Filter by event type',
  })
  @IsOptional()
  @IsIn(['ONSITE', 'ONLINE', 'HYBRID'])
  eventType?: 'ONSITE' | 'ONLINE' | 'HYBRID';

  @ApiPropertyOptional({ description: 'Filter by event UUID' })
  @IsOptional()
  @IsUUID()
  eventId?: string;

  @ApiPropertyOptional({ description: 'Filter by student UUID' })
  @IsOptional()
  @IsUUID()
  studentId?: string;

  @ApiPropertyOptional({ description: 'Filter by trainer UUID' })
  @IsOptional()
  @IsUUID()
  trainerId?: string;

  @ApiPropertyOptional({
    enum: ['DAY', 'WEEK', 'MONTH'],
    default: 'MONTH',
    description: 'Grouping granularity for trend reports',
  })
  @IsOptional()
  @IsIn(['DAY', 'WEEK', 'MONTH'])
  groupBy?: EventGroupBy;

  @ApiPropertyOptional({
    minimum: 1,
    maximum: 100,
    default: 10,
    description: 'Result limit for rankings',
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
