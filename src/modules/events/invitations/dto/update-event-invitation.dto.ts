import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';

import { EventInvitationStatus } from '../../enums/event-invitation-status.enum.js';

export class UpdateEventInvitationDto {
  @ApiPropertyOptional({ enum: EventInvitationStatus })
  @IsOptional()
  @IsEnum(EventInvitationStatus)
  status?: EventInvitationStatus;

  @ApiPropertyOptional({ example: '2026-12-12T17:00:00Z' })
  @IsOptional()
  @IsDateString()
  expiresAt?: string;

  @ApiPropertyOptional({ example: 'Invitation revoked by coordinator.' })
  @IsOptional()
  @IsString()
  revokedAt?: string;
}
