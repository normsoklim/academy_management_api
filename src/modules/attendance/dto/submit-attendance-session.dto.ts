import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

export class SubmitAttendanceSessionDto {
  @ApiProperty({ description: 'Attendance session id' })
  @IsUUID()
  sessionId: string;

  @ApiPropertyOptional({
    description: 'Optional note recorded with the submission.',
    maxLength: 1000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  note: string | null;
}

export class CorrectAttendanceDto {
  @ApiProperty({ description: 'Attendance record id' })
  @IsUUID()
  recordId: string;

  @ApiProperty({ description: 'New attendance status' })
  @IsUUID()
  status: string;

  @ApiProperty({
    description: 'Reason for correcting an already submitted record.',
    minLength: 1,
    maxLength: 1000,
  })
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  reason: string;
}
