import { IsString, IsOptional } from 'class-validator';

/**
 * ABA PayWay callback payload.
 *
 * This represents the data sent by ABA PayWay after a payment is completed.
 * The callback is verified using HMAC SHA-512 signature before processing.
 *
 * PayWay only sends the fields relevant to the transaction, so every field is
 * optional here; the controller validates the ones it actually needs.
 */
export class PaywayCallbackDto {
  @IsOptional()
  @IsString()
  tran_id?: string;

  @IsOptional()
  @IsString()
  payway_id?: string;

  @IsOptional()
  @IsString()
  amount?: string;

  @IsOptional()
  @IsString()
  currency?: string;

  @IsOptional()
  @IsString()
  status?: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsString()
  paid_at?: string;

  @IsOptional()
  @IsString()
  req_time?: string;

  @IsOptional()
  @IsString()
  hash?: string;

  @IsOptional()
  @IsString()
  firstname?: string;

  @IsOptional()
  @IsString()
  lastname?: string;

  @IsOptional()
  @IsString()
  email?: string;

  @IsOptional()
  @IsString()
  phone?: string;

  // Additional fields PayWay includes in callbacks. They are accepted so the
  // global ValidationPipe (forbidNonWhitelisted) does not reject the callback.
  @IsOptional()
  @IsString()
  apv?: string;

  @IsOptional()
  @IsString()
  payment_option?: string;

  @IsOptional()
  @IsString()
  merchant_id?: string;

  @IsOptional()
  @IsString()
  return_url?: string;

  @IsOptional()
  @IsString()
  cancel_url?: string;

  @IsOptional()
  @IsString()
  continue_success_url?: string;

  @IsOptional()
  @IsString()
  return_deeplink?: string;

  @IsOptional()
  @IsString()
  custom_fields?: string;

  @IsOptional()
  @IsString()
  return_params?: string;

  @IsOptional()
  @IsString()
  payout?: string;

  @IsOptional()
  @IsString()
  lifetime?: string;

  @IsOptional()
  @IsString()
  additional_params?: string;

  @IsOptional()
  @IsString()
  google_pay_token?: string;

  @IsOptional()
  @IsString()
  skip_success_page?: string;

  @IsOptional()
  @IsString()
  items?: string;

  @IsOptional()
  @IsString()
  shipping?: string;

  @IsOptional()
  @IsString()
  type?: string;
}
