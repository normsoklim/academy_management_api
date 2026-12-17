import { IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * Verify a pending/processing payment.
 *
 * Only an authorized accountant/payment verifier may call this endpoint.
 * The reason is recorded in the payment status history and audit log.
 */
export class VerifyPaymentDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
