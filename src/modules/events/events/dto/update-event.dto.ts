import {
  IsBoolean,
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
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';

import { EventStatus } from '../../enums/event-status.enum.js';
import { EventType } from '../../enums/event-type.enum.js';
import { EventVisibility } from '../../enums/event-visibility.enum.js';

export class UpdateEventDto {
  @ApiPropertyOptional({ example: 'Web Development Workshop' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional({ example: 'web-development-workshop', maxLength: 220 })
  @IsOptional()
  @IsString()
  @MaxLength(220)
  slug?: string;

  @ApiPropertyOptional({ example: 'Learn web development in one day.' })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  shortDescription?: string;

  @ApiPropertyOptional({ example: 'Full description...' })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiPropertyOptional({ example: 'category-uuid' })
  @IsOptional()
  @IsUUID()
  categoryId?: string;

  @ApiPropertyOptional({ enum: EventType })
  @IsOptional()
  @IsEnum(EventType)
  eventType?: EventType;

  @ApiPropertyOptional({ enum: EventVisibility })
  @IsOptional()
  @IsEnum(EventVisibility)
  visibility?: EventVisibility;

  @ApiPropertyOptional({ enum: EventStatus })
  @IsOptional()
  @IsEnum(EventStatus)
  status?: EventStatus;

  @ApiPropertyOptional({ example: false })
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === 'true' || value === true)
  approvalRequired?: boolean;

  @ApiPropertyOptional({ example: 100, minimum: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  capacity?: number;

  @ApiPropertyOptional({ example: '2026-12-01T08:00:00Z' })
  @IsOptional()
  @IsDateString()
  registrationStartAt?: string;

  @ApiPropertyOptional({ example: '2026-12-10T17:00:00Z' })
  @IsOptional()
  @IsDateString()
  registrationEndAt?: string;

  @ApiPropertyOptional({ example: '2026-12-15T08:00:00Z' })
  @IsOptional()
  @IsDateString()
  eventStartAt?: string;

  @ApiPropertyOptional({ example: '2026-12-15T17:00:00Z' })
  @IsOptional()
  @IsDateString()
  eventEndAt?: string;

  @ApiPropertyOptional({ example: 'Main Hall, Building A' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  venueName?: string;

  @ApiPropertyOptional({ example: '123 Street, Phnom Penh' })
  @IsOptional()
  @IsString()
  venueAddress?: string;

  @ApiPropertyOptional({ example: 'https://meet.example.com/event' })
  @IsOptional()
  @IsString()
  meetingUrl?: string;

  @ApiPropertyOptional({ example: 'organizer-user-uuid' })
  @IsOptional()
  @IsUUID()
  organizerId?: string;

  @ApiPropertyOptional({ example: 'Event cancelled due to weather' })
  @IsOptional()
  @IsString()
  cancellationReason?: string;
}
