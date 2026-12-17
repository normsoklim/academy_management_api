import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

import { BatchScheduleDay } from '../enums/batch-schedule-day.enum.js';

/**
 * One weekly session of a batch. Times are academy-local (`HH:mm`, 24-hour).
 */
export class CreateBatchScheduleDto {
  @ApiProperty({ enum: BatchScheduleDay, example: 'monday' })
  @IsEnum(BatchScheduleDay)
  day: BatchScheduleDay;

  @ApiProperty({ example: '18:00', pattern: '^([01]\\d|2[0-3]):[0-5]\\d$' })
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  startTime: string;

  @ApiProperty({ example: '20:00', pattern: '^([01]\\d|2[0-3]):[0-5]\\d$' })
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/)
  endTime: string;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  roomName?: string;

  @ApiPropertyOptional({ maxLength: 255 })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  locationNote?: string;
}