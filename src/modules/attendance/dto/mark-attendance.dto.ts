import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

import { AttendanceStatus } from '../enums/attendance-status.enum.js';

class AttendanceRecordItem {
  @ApiProperty({ description: 'Student id' })
  @IsUUID()
  studentId: string;

  @ApiProperty({ enum: AttendanceStatus })
  @IsEnum(AttendanceStatus)
  status: AttendanceStatus;

  @ApiPropertyOptional({ description: 'Actual student arrival time' })
  @IsOptional()
  @IsString()
  arrivalTime?: string | null;

  @ApiPropertyOptional({
    description: 'Trainer remarks for this attendance record.',
    maxLength: 1000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  remarks: string | null;
}

export class MarkAttendanceDto {
  @ApiProperty({ description: 'Attendance session id' })
  @IsUUID()
  sessionId: string;

  @ApiProperty({
    description:
      'Records to mark. Each student may appear at most once per session.',
  })
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => AttendanceRecordItem)
  records: AttendanceRecordItem[];

  @ApiPropertyOptional({
    description:
      'Optional free-text note describing the marking session (e.g. bulk mark all present).',
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note: string | null;
}
