import { ApiPropertyOptional } from '@nestjs/swagger';
import {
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

export class QueryAttendanceRecordsDto {
  @ApiPropertyOptional({ description: 'Filter by attendance session id' })
  @IsOptional()
  @IsUUID()
  sessionId?: string | null;

  @ApiPropertyOptional({ description: 'Filter by student id' })
  @IsOptional()
  @IsUUID()
  studentId?: string | null;

  @ApiPropertyOptional({ description: 'Filter by batch id' })
  @IsOptional()
  @IsUUID()
  batchId?: string | null;

  @ApiPropertyOptional({ enum: AttendanceStatus })
  @IsOptional()
  @IsEnum(AttendanceStatus)
  status?: AttendanceStatus | null;

  @ApiPropertyOptional({ description: 'Only records with no status yet (draft)' })
  @IsOptional()
  isUnmarked?: boolean | null;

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
