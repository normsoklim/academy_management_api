import { IsString, MaxLength, MinLength } from 'class-validator';

/**
 * Reject a pending/processing payment.
 *
 * The reason is mandatory and is recorded in the payment status history
 * and audit log. The payment moves to FAILED and its reservation is released.
 */
export class RejectPaymentDto {
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason: string;
}
