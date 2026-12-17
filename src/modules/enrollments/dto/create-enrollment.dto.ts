import {
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';

/**
 * Payload for creating an enrollment.
 *
 * The client submits only the student, the batch and an optional approved
 * discount. `basePrice`, `finalPrice`, `currency` and `status` are calculated
 * and controlled by the server so a client cannot manipulate the agreed price.
 */
export class CreateEnrollmentDto {
  @IsUUID()
  studentId: string;

  @IsUUID()
  batchId: string;

  @IsOptional()
  @Matches(/^\d{1,10}(\.\d{1,2})?$/)
  discountAmount?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}