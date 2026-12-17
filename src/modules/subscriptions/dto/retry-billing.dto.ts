import { IsOptional, IsUUID } from 'class-validator';

/**
 * Retry prepares the outstanding billing cycle/invoice for another payment
 * attempt. Payment attempts themselves stay in the Payment module.
 */
export class RetryBillingDto {
  @IsOptional()
  @IsUUID()
  billingCycleId?: string;

  @IsOptional()
  @IsUUID()
  invoiceId?: string;
}
