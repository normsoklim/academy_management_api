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
import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';

import { EventRegistrationStatus } from '../../enums/event-registration-status.enum.js';

export class UpdateEventRegistrationDto {
  @ApiPropertyOptional({ enum: EventRegistrationStatus })
  @IsOptional()
  @IsEnum(EventRegistrationStatus)
  status?: EventRegistrationStatus;

  @ApiPropertyOptional({ example: 'Approved after document review.' })
  @IsOptional()
  @IsString()
  rejectionReason?: string;

  @ApiPropertyOptional({ example: 'Participant requested cancellation.' })
  @IsOptional()
  @IsString()
  cancellationReason?: string;

  @ApiPropertyOptional({ example: 'reviewer-user-uuid' })
  @IsOptional()
  @IsUUID()
  reviewedBy?: string;

  @ApiPropertyOptional({ example: 'Waitlist position updated.' })
  @IsOptional()
  @IsString()
  registrationNote?: string;

  @ApiPropertyOptional({ example: 1, minimum: 1 })
  @IsOptional()
  @IsInt()
  @Min(1)
  waitlistPosition?: number;
}
