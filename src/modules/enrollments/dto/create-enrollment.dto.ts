import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
  Min,
} from 'class-validator';

const normalizeCode = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

/**
 * Payload for creating an enrollment.
 *
 * The client submits only the student, the batch, and an optional promo code.
 * `basePrice`, `discountAmount`, `finalPrice`, `currency` and `status` are
 * recalculated from trusted database data by the server so a client cannot
 * manipulate the agreed price or supply its own discount.
 */
export class CreateEnrollmentDto {
  @IsUUID()
  studentId: string;

  @IsUUID()
  batchId: string;

  @ApiPropertyOptional({
    description: 'Optional promotion code entered during enrollment.',
    example: 'EARLY20',
  })
  @IsOptional()
  @Transform(normalizeCode)
  @IsString()
  @Length(3, 50)
  promoCode?: string;

  @ApiPropertyOptional({
    description:
      'Optional number of participants in a grouped registration used to evaluate group-tier discounts.',
    example: 3,
    minimum: 2,
  })
  @IsOptional()
  @IsInt()
  @Min(2)
  groupParticipantCount?: number;

  @ApiPropertyOptional({
    description: 'Internal staff notes for the enrollment.',
    maxLength: 1000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
