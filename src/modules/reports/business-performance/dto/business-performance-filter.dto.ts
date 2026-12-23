import {
  IsDateString,
  IsIn,
  IsOptional,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

import { IsValidDateRange } from '../../common/decorators/is-valid-date-range.decorator.js';

export type BusinessPerformanceGroupBy = 'DAY' | 'WEEK' | 'MONTH';

export class BusinessPerformanceFilterDto {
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

  @ApiPropertyOptional({
    enum: ['DAY', 'WEEK', 'MONTH'],
    default: 'MONTH',
    description: 'Grouping granularity for trend reports',
  })
  @IsOptional()
  @IsIn(['DAY', 'WEEK', 'MONTH'])
  groupBy?: BusinessPerformanceGroupBy;

  @ApiPropertyOptional({
    enum: ['USD', 'KHR'],
    default: 'USD',
    description: 'Currency for financial metrics',
  })
  @IsOptional()
  @IsIn(['USD', 'KHR'])
  currency?: 'USD' | 'KHR';
}
