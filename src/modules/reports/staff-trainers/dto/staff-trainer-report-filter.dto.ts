import {
  IsDateString,
  IsIn,
  IsOptional,
  IsUUID,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

import { IsValidDateRange } from '../../common/decorators/is-valid-date-range.decorator.js';

export type StaffTrainerGroupBy = 'DAY' | 'WEEK' | 'MONTH';

export class StaffTrainerReportFilterDto {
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

  @ApiPropertyOptional({
    enum: ['DAY', 'WEEK', 'MONTH'],
    default: 'MONTH',
    description: 'Grouping granularity for trend reports',
  })
  @IsOptional()
  @IsIn(['DAY', 'WEEK', 'MONTH'])
  groupBy?: StaffTrainerGroupBy;

  @ApiPropertyOptional({
    enum: ['STAFF', 'TRAINER', 'ALL'],
    default: 'ALL',
    description: 'Employee type filter',
  })
  @IsOptional()
  @IsIn(['STAFF', 'TRAINER', 'ALL'])
  employeeType?: 'STAFF' | 'TRAINER' | 'ALL';
}
