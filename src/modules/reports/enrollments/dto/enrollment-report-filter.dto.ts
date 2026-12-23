import {
  IsDateString,
  IsEnum,
  IsOptional,
  IsUUID,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

import { IsValidDateRange } from '../../common/decorators/is-valid-date-range.decorator.js';
import { ReportGroupBy } from '../../students/dto/student-report-filter.dto.js';

export class EnrollmentReportFilterDto {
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

  @ApiPropertyOptional({ description: 'Filter by student UUID' })
  @IsOptional()
  @IsUUID()
  studentId?: string;

  @ApiPropertyOptional({
    enum: ReportGroupBy,
    default: ReportGroupBy.MONTH,
    description: 'Grouping granularity for trend reports',
  })
  @IsOptional()
  @IsEnum(ReportGroupBy)
  groupBy?: ReportGroupBy;
}

export class EnrollmentGrowthFilterDto {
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
