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

import { AttendanceSessionStatus } from '../enums/attendance-session-status.enum.js';

export class QueryAttendanceSessionsDto {
  @ApiPropertyOptional({ description: 'Filter by batch id' })
  @IsOptional()
  @IsUUID()
  batchId?: string | null;

  @ApiPropertyOptional({ description: 'Filter by course id' })
  @IsOptional()
  @IsUUID()
  courseId?: string | null;

  @ApiPropertyOptional({ description: 'Filter by trainer id (user id)' })
  @IsOptional()
  @IsUUID()
  trainerId?: string | null;

  @ApiPropertyOptional({ enum: AttendanceSessionStatus })
  @IsOptional()
  @IsEnum(AttendanceSessionStatus)
  status?: AttendanceSessionStatus | null;

  @ApiPropertyOptional({ example: '2026-12-01' })
  @IsOptional()
  @IsDateString()
  classDateFrom?: string | null;

  @ApiPropertyOptional({ example: '2026-12-31' })
  @IsOptional()
  @IsDateString()
  classDateTo?: string | null;

  @ApiPropertyOptional({ example: 1, minimum: 1 })
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  @IsOptional()
  page?: number;

  @ApiPropertyOptional({ example: 20, minimum: 1, maximum: 100 })
  @Type(() => Number)
  @IsInt()
  @IsPositive()
  @Min(1)
  @Max(100)
  @IsOptional()
  limit?: number;
}
