import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

import { ExcuseStatus } from '../enums/excuse-status.enum.js';

export class RequestAttendanceExcuseDto {
  @ApiProperty({ description: 'Attendance record the absence relates to' })
  @IsUUID()
  attendanceRecordId: string;

  @ApiProperty({
    description: 'Reason for the absence.',
    minLength: 1,
    maxLength: 2000,
  })
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  reason: string;
}

export class ApproveAttendanceExcuseDto {
  @ApiProperty({ description: 'Excuse request id' })
  @IsUUID()
  excuseId: string;

  @ApiProperty({ enum: ExcuseStatus, description: 'APPROVED or REJECTED' })
  @IsEnum(ExcuseStatus)
  status: ExcuseStatus;

  @ApiPropertyOptional({
    description: 'Required when rejecting an excuse.',
    maxLength: 1000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reviewNote: string | null;
}
