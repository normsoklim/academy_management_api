import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

/**
 * Request a refund against a successful payment.
 *
 * The refund starts as PENDING and must be approved, processed and completed
 * by authorized users. The original payment is never modified.
 */
export class CreateRefundDto {
  @Matches(/^\d{1,10}(\.\d{1,2})?$/)
  amount: string;

  @IsString()
  @MinLength(5)
  @MaxLength(1000)
  reason: string;
}
