import {
  IsEnum,
  IsObject,
  IsOptional,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export enum ReportExportKey {
  DASHBOARD = 'DASHBOARD',
  STUDENTS = 'STUDENTS',
  ENROLLMENTS = 'ENROLLMENTS',
  REVENUE = 'REVENUE',
  COURSES = 'COURSES',
  MEMBERSHIPS = 'MEMBERSHIPS',
  CERTIFICATES = 'CERTIFICATES',
  LMS = 'LMS',
  EVENTS = 'EVENTS',
  STAFF_TRAINERS = 'STAFF_TRAINERS',
  BUSINESS_PERFORMANCE = 'BUSINESS_PERFORMANCE',
}

export enum ReportExportFormat {
  CSV = 'CSV',
  XLSX = 'XLSX',
  PDF = 'PDF',
}

export class CreateReportExportDto {
  @ApiProperty({
    enum: ReportExportKey,
    description: 'Report type to export',
  })
  @IsEnum(ReportExportKey)
  reportKey: ReportExportKey;

  @ApiProperty({
    enum: ReportExportFormat,
    default: ReportExportFormat.CSV,
    description: 'Export file format',
  })
  @IsEnum(ReportExportFormat)
  format: ReportExportFormat;

  @ApiPropertyOptional({
    description: 'Report-specific filters',
  })
  @IsOptional()
  @IsObject()
  filters?: Record<string, unknown>;
}
