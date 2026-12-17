import {
  IsDateString,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
} from 'class-validator';

/**
 * Create and issue an invoice for an enrollment.
 *
 * The client only chooses the enrollment, due date, billing purpose and
 * notes. Prices, totals and currency are calculated by the backend from the
 * agreed enrollment price.
 */
export class CreateInvoiceDto {
  @IsUUID()
  enrollmentId: string;

  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @IsOptional()
  @IsString()
  @Length(1, 50)
  billingPurpose?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}
