import {
  IsDateString,
  IsEnum,
  IsOptional,
  IsUUID,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

import { IsValidDateRange } from '../../common/decorators/is-valid-date-range.decorator.js';

export enum ReportGroupBy {
  DAY = 'DAY',
  WEEK = 'WEEK',
  MONTH = 'MONTH',
}

export class StudentReportFilterDto {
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

  @ApiPropertyOptional({ description: 'Filter by department UUID' })
  @IsOptional()
  @IsUUID()
  departmentId?: string;

  @ApiPropertyOptional({ description: 'Filter by academic year UUID' })
  @IsOptional()
  @IsUUID()
  academicYearId?: string;

  @ApiPropertyOptional({
    enum: ReportGroupBy,
    default: ReportGroupBy.MONTH,
    description: 'Grouping granularity for trend reports',
  })
  @IsOptional()
  @IsEnum(ReportGroupBy)
  groupBy?: ReportGroupBy;
}

export class StudentGrowthFilterDto {
  @ApiPropertyOptional({ description: 'Current period start date (ISO 8601)' })
  @IsOptional()
  @IsDateString()
  @IsValidDateRange()
  currentStartDate?: string;

  @ApiPropertyOptional({ description: 'Current period end date (ISO 8601)' })
  @IsOptional()
  @IsDateString()
  @IsValidDateRange()
  currentEndDate?: string;

  @ApiPropertyOptional({
    description: 'Previous period start date (ISO 8601)',
  })
  @IsOptional()
  @IsDateString()
  @IsValidDateRange()
  previousStartDate?: string;

  @ApiPropertyOptional({
    description: 'Previous period end date (ISO 8601)',
  })
  @IsOptional()
  @IsDateString()
  @IsValidDateRange()
  previousEndDate?: string;
}
