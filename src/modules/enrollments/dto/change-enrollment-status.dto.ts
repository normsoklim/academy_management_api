import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

import { EnrollmentStatus } from '../enums/enrollment-status.enum.js';

/**
 * Payload for changing an enrollment's status.
 *
 * The server enforces the allowed transition graph (for example PENDING can
 * only move to CONFIRMED or CANCELLED), so an arbitrary status value is
 * rejected even when the enum itself accepts it.
 */
export class ChangeEnrollmentStatusDto {
  @IsEnum(EnrollmentStatus)
  status: EnrollmentStatus;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}