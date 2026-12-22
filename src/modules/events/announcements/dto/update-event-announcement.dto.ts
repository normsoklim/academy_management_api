import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';

import { EventAnnouncementStatus } from '../../enums/event-announcement-status.enum.js';
import { EventAnnouncementAudience } from '../../enums/event-announcement-audience.enum.js';

export class UpdateEventAnnouncementDto {
  @ApiPropertyOptional({ example: 'Venue change notice' })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional({ example: 'The venue has been changed to Building B.' })
  @IsOptional()
  @IsString()
  message?: string;

  @ApiPropertyOptional({ enum: EventAnnouncementAudience })
  @IsOptional()
  @IsEnum(EventAnnouncementAudience)
  audience?: EventAnnouncementAudience;

  @ApiPropertyOptional({ enum: EventAnnouncementStatus })
  @IsOptional()
  @IsEnum(EventAnnouncementStatus)
  status?: EventAnnouncementStatus;

  @ApiPropertyOptional({ example: 'publisher-user-uuid' })
  @IsOptional()
  @IsUUID()
  publishedBy?: string;
}
