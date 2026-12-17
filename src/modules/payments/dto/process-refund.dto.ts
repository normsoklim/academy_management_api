import { IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * Complete a refund after the money has actually been returned.
 *
 * `transactionReference` is the bank/provider reference of the outgoing
 * transfer. `reason` is recorded in the refund status history and audit log.
 */
export class ProcessRefundDto {
  @IsOptional()
  @IsString()
  @MaxLength(150)
  transactionReference?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
