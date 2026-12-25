import {
  IsEnum,
  IsOptional,
  IsString,
  IsUrl,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';

import { PaymentMethod } from '../enums/payment-method.enum.js';
import { PaymentProvider } from '../enums/payment-provider.enum.js';

/**
 * Create a payment (installment) against an enrollment.
 *
 * The client never sends a status: new payments are always created as
 * PENDING (or PROCESSING for provider-initiated flows) and only trusted
 * backend operations (accountant verification or a signed provider webhook)
 * can move them to SUCCEEDED.
 */
export class CreatePaymentDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  idempotencyKey?: string;

  /**
   * Required for course-fee payments. Omit it for membership (or other
   * invoice-based) payments; the invoice identifies the billing subject.
   */
  @IsOptional()
  @IsUUID()
  enrollmentId?: string;

  @IsUUID()
  invoiceId: string;

  /**
   * Payment amount. Optional: when omitted, the invoice's totalAmount is used
   * automatically (useful for Bakong KHQR testing where the amount should
   * match the invoice exactly, e.g. 0.1 USD).
   */
  @IsOptional()
  @Matches(/^\d{1,10}(\.\d{1,2})?$/)
  amount?: string;

  @IsEnum(PaymentMethod)
  method: PaymentMethod;

  /**
   * Payment processor that will settle this payment. Defaults to MANUAL for
   * cash/bank-transfer/offline payments. Provider-initiated flows (PayWay
   * checkout, direct Bakong) must set this explicitly so the payment can be
   * reconciled against the correct merchant account.
   */
  @IsOptional()
  @IsEnum(PaymentProvider)
  provider?: PaymentProvider;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  transactionReference?: string;

  @IsOptional()
  @IsUrl({ require_protocol: true })
  proofUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
