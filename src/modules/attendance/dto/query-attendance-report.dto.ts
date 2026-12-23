import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsPositive,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';

import { AttendanceStatus } from '../enums/attendance-status.enum.js';

export class QueryAttendanceReportDto {
  @ApiPropertyOptional({ description: 'Filter by student id' })
  @IsOptional()
  @IsUUID()
  studentId?: string | null;

  @ApiPropertyOptional({ description: 'Filter by trainer id (user id)' })
  @IsOptional()
  @IsUUID()
  trainerId?: string | null;

  @ApiPropertyOptional({ description: 'Filter by course id' })
  @IsOptional()
  @IsUUID()
  courseId?: string | null;

  @ApiPropertyOptional({ description: 'Filter by batch id' })
  @IsOptional()
  @IsUUID()
  batchId?: string | null;

  @ApiPropertyOptional({ enum: AttendanceStatus })
  @IsOptional()
  @IsEnum(AttendanceStatus)
  status?: AttendanceStatus | null;

  @ApiPropertyOptional({ example: '2026-12-01' })
  @IsOptional()
  @IsDateString()
  dateFrom?: string | null;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsOptional()
  @IsDateString()
  dateTo?: string | null;

  @ApiPropertyOptional({ example: 1, minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  @IsOptional()
  page?: number;

  @ApiPropertyOptional({ example: 50, minimum: 1, maximum: 200 })
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  @Min(1)
  @Max(200)
  @IsOptional()
  limit?: number;
}
