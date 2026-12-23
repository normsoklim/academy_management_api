import {
  IsDateString,
  IsIn,
  IsOptional,
  IsUUID,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

import { IsValidDateRange } from '../../common/decorators/is-valid-date-range.decorator.js';

export type LmsGroupBy = 'DAY' | 'WEEK' | 'MONTH';

export class LmsReportFilterDto {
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

  @ApiPropertyOptional({ description: 'Filter by course UUID' })
  @IsOptional()
  @IsUUID()
  courseId?: string;

  @ApiPropertyOptional({ description: 'Filter by batch UUID' })
  @IsOptional()
  @IsUUID()
  batchId?: string;

  @ApiPropertyOptional({ description: 'Filter by learning module UUID' })
  @IsOptional()
  @IsUUID()
  moduleId?: string;

  @ApiPropertyOptional({ description: 'Filter by student UUID' })
  @IsOptional()
  @IsUUID()
  studentId?: string;

  @ApiPropertyOptional({
    enum: ['DAY', 'WEEK', 'MONTH'],
    default: 'MONTH',
    description: 'Grouping granularity for trend reports',
  })
  @IsOptional()
  @IsIn(['DAY', 'WEEK', 'MONTH'])
  groupBy?: LmsGroupBy;
}
