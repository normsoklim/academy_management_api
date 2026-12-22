import {
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';

export class CreateEventScheduleDto {
  @ApiProperty({ example: 'Introduction to Web Development' })
  @IsString()
  @MaxLength(200)
  title: string;

  @ApiPropertyOptional({ example: 'Course introduction and overview.' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({ example: '2026-12-15T08:00:00Z' })
  @IsDateString()
  startAt: string;

  @ApiProperty({ example: '2026-12-15T10:00:00Z' })
  @IsDateString()
  endAt: string;

  @ApiPropertyOptional({ example: 'Main Hall' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  venueName?: string;

  @ApiPropertyOptional({ example: 'Building A, Room 101' })
  @IsOptional()
  @IsString()
  venueAddress?: string;

  @ApiPropertyOptional({ example: 'https://meet.example.com/session1' })
  @IsOptional()
  @IsString()
  meetingUrl?: string;

  @ApiPropertyOptional({ example: 0, default: 0, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  displayOrder?: number;
}
