import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class UpdateAttendanceSessionDto {
  @ApiPropertyOptional({ description: 'Class title', maxLength: 255 })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  sessionTitle: string | null;

  @ApiPropertyOptional({ example: '2026-12-24' })
  @IsOptional()
  @IsString()
  sessionDate: string | null;

  @ApiPropertyOptional({ description: 'Class start time' })
  @IsOptional()
  @IsString()
  startTime: string | null;

  @ApiPropertyOptional({ description: 'Class end time' })
  @IsOptional()
  @IsString()
  endTime: string | null;

  @ApiPropertyOptional({ description: 'Optional notes', maxLength: 2000 })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes: string | null;
}
