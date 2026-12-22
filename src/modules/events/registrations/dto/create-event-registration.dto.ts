import {
  IsBoolean,
  IsDateString,
  IsEmail,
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

import { EventParticipantType } from '../../enums/event-participant-type.enum.js';
import { EventRegistrationStatus } from '../../enums/event-registration-status.enum.js';

export class CreateEventRegistrationDto {
  @ApiProperty({ example: 'event-uuid' })
  @IsUUID()
  eventId: string;

  @ApiProperty({ enum: EventParticipantType })
  @IsEnum(EventParticipantType)
  participantType: EventParticipantType;

  @ApiPropertyOptional({ example: 'user-uuid' })
  @IsOptional()
  @IsUUID()
  userId?: string;

  @ApiPropertyOptional({ example: 'student-uuid' })
  @IsOptional()
  @IsUUID()
  studentId?: string;

  @ApiPropertyOptional({ example: 'trainer-uuid' })
  @IsOptional()
  @IsUUID()
  trainerId?: string;

  @ApiProperty({ example: 'John Doe' })
  @IsString()
  @MaxLength(200)
  fullName: string;

  @ApiProperty({ example: 'john.doe@example.com' })
  @IsEmail()
  @MaxLength(255)
  email: string;

  @ApiPropertyOptional({ example: '0123456789', maxLength: 30 })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phoneNumber?: string;

  @ApiPropertyOptional({ example: 'PENDING', enum: EventRegistrationStatus })
  @IsOptional()
  @IsEnum(EventRegistrationStatus)
  status?: EventRegistrationStatus;

  @ApiPropertyOptional({ example: 'Any special requirements?' })
  @IsOptional()
  @IsString()
  registrationNote?: string;
}
