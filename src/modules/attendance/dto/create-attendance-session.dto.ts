import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

import { AttendanceSessionStatus } from '../enums/attendance-session-status.enum.js';

export class CreateAttendanceSessionDto {
  @ApiProperty({ description: 'Batch to open the attendance session for' })
  @IsUUID()
  batchId: string;

  @ApiPropertyOptional({ description: 'Related course' })
  @IsOptional()
  @IsUUID()
  courseId: string | null;

  @ApiPropertyOptional({ description: 'Trainer responsible for the session' })
  @IsOptional()
  @IsUUID()
  trainerId: string | null;

  @ApiPropertyOptional({ description: 'Class title', maxLength: 255 })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  sessionTitle: string | null;

  @ApiProperty({ example: '2026-12-23' })
  @IsDateString()
  sessionDate: string;

  @ApiPropertyOptional({ description: 'Class start time' })
  @IsOptional()
  @IsString()
  startTime: string | null;

  @ApiPropertyOptional({ description: 'Class end time' })
  @IsOptional()
  @IsString()
  endTime: string | null;

  @ApiPropertyOptional({
    enum: AttendanceSessionStatus,
    default: AttendanceSessionStatus.DRAFT,
    description: 'Defaults to draft. Submitted sessions lock attendance.',
  })
  @IsOptional()
  @IsEnum(AttendanceSessionStatus)
  status: AttendanceSessionStatus;

  @ApiPropertyOptional({ description: 'Optional notes', maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes: string | null;
}
