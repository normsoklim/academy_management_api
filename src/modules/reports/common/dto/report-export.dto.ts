import { IsEnum, IsOptional } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

import type { ReportPeriodKey } from '../types/report-period.type.js';

export class ReportExportDto {
  @ApiPropertyOptional({
    enum: ['dashboard', 'students', 'enrollments', 'revenue', 'courses', 'memberships', 'certificates', 'lms', 'events', 'staff-trainers', 'business-performance'],
    default: 'dashboard',
    description: 'Report type to export',
  })
  @IsOptional()
  @IsEnum([
    'dashboard',
    'students',
    'enrollments',
    'revenue',
    'courses',
    'memberships',
    'certificates',
    'lms',
    'events',
    'staff-trainers',
    'business-performance',
  ] as const)
  reportType?: 'dashboard' | 'students' | 'enrollments' | 'revenue' | 'courses' | 'memberships' | 'certificates' | 'lms' | 'events' | 'staff-trainers' | 'business-performance' = 'dashboard';

  @ApiPropertyOptional({
    enum: ['excel', 'csv', 'pdf'],
    default: 'excel',
    description: 'Export file format',
  })
  @IsOptional()
  @IsEnum(['excel', 'csv', 'pdf'])
  format: 'excel' | 'csv' | 'pdf' = 'excel';

  @ApiPropertyOptional({
    enum: ['today', 'this-week', 'this-month', 'last-month', 'this-quarter', 'this-year', 'custom'],
    default: 'this-month',
    description: 'Reporting period',
  })
  @IsOptional()
  @IsEnum([
    'today',
    'this-week',
    'this-month',
    'last-month',
    'this-quarter',
    'this-year',
    'custom',
  ] as const)
  period?: ReportPeriodKey;

  @ApiPropertyOptional({ description: 'Inclusive start date (ISO 8601)' })
  @IsOptional()
  startDate?: string;

  @ApiPropertyOptional({ description: 'Inclusive end date (ISO 8601)' })
  @IsOptional()
  endDate?: string;

  @ApiPropertyOptional({ description: 'Data to export (array of records)' })
  @IsOptional()
  data?: unknown[];
}
