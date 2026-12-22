import {
  IsBoolean,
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

import { EventAnnouncementStatus } from '../../enums/event-announcement-status.enum.js';
import { EventAnnouncementAudience } from '../../enums/event-announcement-audience.enum.js';

export class CreateEventAnnouncementDto {
  @ApiProperty({ example: 'event-uuid' })
  @IsUUID()
  eventId: string;

  @ApiProperty({ example: 'Venue change notice' })
  @IsString()
  @MaxLength(200)
  title: string;

  @ApiProperty({ example: 'The venue has been changed to Building B.' })
  @IsString()
  message: string;

  @ApiProperty({ enum: EventAnnouncementAudience })
  @IsEnum(EventAnnouncementAudience)
  audience: EventAnnouncementAudience;

  @ApiPropertyOptional({ enum: EventAnnouncementStatus, default: 'DRAFT' })
  @IsOptional()
  @IsEnum(EventAnnouncementStatus)
  status?: EventAnnouncementStatus;

  @ApiPropertyOptional({ example: 'publisher-user-uuid' })
  @IsOptional()
  @IsUUID()
  publishedBy?: string;
}
