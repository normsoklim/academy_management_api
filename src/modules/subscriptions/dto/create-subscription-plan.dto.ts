import { Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumberString,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

import { BillingInterval } from '../enums/billing-interval.enum.js';

export class SubscriptionPlanFeatureDto {
  @IsString()
  @Length(2, 50)
  code: string;

  @IsString()
  @Length(2, 255)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @IsBoolean()
  isEnabled?: boolean;
}

export class CreateSubscriptionPlanDto {
  @IsString()
  @Length(2, 50)
  code: string;

  @IsString()
  @Length(2, 150)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsEnum(BillingInterval)
  billingInterval: BillingInterval;

  @IsInt()
  @Min(1)
  @Max(12)
  intervalCount: number;

  @IsNumberString()
  price: string;

  @IsString()
  @Length(3, 3)
  currency: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(30)
  trialDays?: number;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsBoolean()
  isPublic?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  sortOrder?: number;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SubscriptionPlanFeatureDto)
  features?: SubscriptionPlanFeatureDto[];
}
