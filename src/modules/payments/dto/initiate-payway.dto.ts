import { IsEnum, IsOptional, IsString, IsUUID, Matches, MaxLength } from 'class-validator';

import { PaymentMethod } from '../enums/payment-method.enum.js';

/**
 * Request to start an ABA Payway checkout for an enrollment.
 *
 * The server creates a PENDING payment, then asks PayWay for a checkout URL.
 * The payment is only SUCCEEDED once PayWay's signed callback confirms it —
 * never from the browser returning to the success URL.
 */
export class InitiatePaywayDto {
  @IsOptional()
  @IsUUID()
  enrollmentId?: string;

  @IsUUID()
  invoiceId: string;

  @Matches(/^\d{1,10}(\.\d{1,2})?$/)
  amount: string;

  @IsOptional()
  @IsEnum(PaymentMethod)
  method?: PaymentMethod;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  paymentOption?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  idempotencyKey?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  returnUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  cancelUrl?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  firstname?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  lastname?: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  phone?: string;
}