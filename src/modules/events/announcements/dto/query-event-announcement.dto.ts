import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';

import { EventAnnouncementStatus } from '../../enums/event-announcement-status.enum.js';
import { EventAnnouncementAudience } from '../../enums/event-announcement-audience.enum.js';

export class QueryEventAnnouncementDto {
  @ApiPropertyOptional({ example: 'event-uuid' })
  @IsOptional()
  @IsUUID()
  eventId?: string;

  @ApiPropertyOptional({ enum: EventAnnouncementStatus })
  @IsOptional()
  @IsEnum(EventAnnouncementStatus)
  status?: EventAnnouncementStatus;

  @ApiPropertyOptional({ enum: EventAnnouncementAudience })
  @IsOptional()
  @IsEnum(EventAnnouncementAudience)
  audience?: EventAnnouncementAudience;

  @ApiPropertyOptional({ example: true })
  @IsOptional()
  @IsBoolean()
  @Transform(({ value }) => value === 'true' || value === true)
  isPublished?: boolean;

  @ApiPropertyOptional({ example: 'john' })
  @IsOptional()
  @IsString()
  search?: string;

  @ApiPropertyOptional({ example: 1, minimum: 1, default: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  page?: number;

  @ApiPropertyOptional({ example: 10, minimum: 1, maximum: 100, default: 10 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;
}
