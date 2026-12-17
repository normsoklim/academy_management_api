import { IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * Administrative edits to an existing enrollment.
 *
 * Only free-text notes are editable. The student and batch are immutable after
 * creation: if a student needs a different batch, cancel this enrollment
 * according to policy and create a new one instead.
 */
export class UpdateEnrollmentDto {
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}