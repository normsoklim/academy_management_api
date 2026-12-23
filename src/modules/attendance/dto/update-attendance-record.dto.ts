import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

import { AttendanceStatus } from '../enums/attendance-status.enum.js';

export class UpdateAttendanceRecordDto {
  @ApiProperty({ enum: AttendanceStatus, description: 'New attendance status' })
  @IsEnum(AttendanceStatus)
  status: AttendanceStatus;

  @ApiPropertyOptional({ description: 'Actual student arrival time' })
  @IsOptional()
  @IsDateString()
  arrivalTime: string | null;

  @ApiPropertyOptional({
    description: 'Trainer remarks for this attendance record.',
    maxLength: 1000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  remarks: string | null;
}
