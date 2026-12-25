import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class UpdatePaymentSettingsDto {
  @IsOptional()
  @IsBoolean()
  abaPaywayEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  bakongEnabled?: boolean;

  @IsOptional()
  @IsIn(['SANDBOX', 'PRODUCTION'])
  environment?: string;

  @IsOptional()
  @IsIn(['USD', 'KHR'])
  defaultCurrency?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1440)
  qrExpiryMinutes?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  changeReason?: string;
}
