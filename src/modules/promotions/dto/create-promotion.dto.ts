import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  MaxLength,
  Min,
  Validate,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import { DiscountType } from '../enums/discount-type.enum.js';
import { PromotionType } from '../enums/promotion-type.enum.js';
import { PromotionEligibilityDto } from './promotion-eligibility.dto.js';
import { PromotionGroupTierDto } from './promotion-group-tier.dto.js';
import {
  PromotionDateRangeConstraint,
  PromotionDiscountValueConstraint,
  PromotionTypeDiscountTypeConstraint,
} from './promotion-validators.js';

const normalizeCode = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

const normalizeCurrency = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

export class CreatePromotionDto {
  @ApiProperty({
    description: 'Promotion name.',
    example: 'Early Bird 20%',
    maxLength: 150,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name: string;

  @ApiPropertyOptional({
    description:
      'Optional unique promo code. Normalized to uppercase and trimmed.',
    example: 'EARLY20',
    minLength: 3,
    maxLength: 50,
  })
  @IsOptional()
  @Transform(normalizeCode)
  @IsString()
  @Length(3, 50)
  code?: string;

  @ApiPropertyOptional({
    description: 'Promotion description.',
    example: '20% off for enrollments before the early-bird deadline.',
    maxLength: 2000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @ApiProperty({
    description: 'Promotion type.',
    enum: PromotionType,
    example: PromotionType.EARLY_BIRD,
  })
  @IsEnum(PromotionType)
  type: PromotionType;

  @ApiPropertyOptional({
    description:
      'How the discount is calculated. Required for PERCENTAGE, FIXED_AMOUNT, and EARLY_BIRD promotions. GROUP promotions use NONE and define a discount type per tier; BOGO promotions use BOGO.',
    enum: DiscountType,
    example: DiscountType.PERCENTAGE,
  })
  @ValidateIf(
    (o: CreatePromotionDto) =>
      o.discountType !== undefined ||
      (o.type !== PromotionType.GROUP && o.type !== PromotionType.BOGO),
  )
  @IsEnum(DiscountType)
  @Validate(PromotionTypeDiscountTypeConstraint)
  discountType?: DiscountType;

  @ApiPropertyOptional({
    description:
      'Discount value. Required for PERCENTAGE, FIXED_AMOUNT, and EARLY_BIRD promotions. Percentages must not exceed 100.',
    example: 20,
    minimum: 0.01,
  })
  @ValidateIf(
    (o: CreatePromotionDto) =>
      o.discountValue !== undefined ||
      o.type === PromotionType.PERCENTAGE ||
      o.type === PromotionType.FIXED_AMOUNT ||
      o.type === PromotionType.EARLY_BIRD,
  )
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Validate(PromotionDiscountValueConstraint)
  discountValue?: number;

  @ApiPropertyOptional({
    description: 'Currency code for fixed-amount promotions.',
    example: 'USD',
    minLength: 3,
    maxLength: 3,
  })
  @IsOptional()
  @Transform(normalizeCurrency)
  @IsString()
  @Length(3, 3)
  currency?: string;

  @ApiProperty({
    description: 'Promotion start date and time (ISO 8601).',
    example: '2026-01-01T00:00:00.000Z',
  })
  @IsDateString()
  startAt: string;

  @ApiProperty({
    description: 'Promotion end date and time (ISO 8601).',
    example: '2026-01-31T23:59:59.000Z',
  })
  @IsDateString()
  @Validate(PromotionDateRangeConstraint)
  endAt: string;

  @ApiPropertyOptional({
    description: 'Minimum number of seats required.',
    example: 1,
    minimum: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  minQuantity?: number;

  @ApiPropertyOptional({
    description: 'Minimum eligible enrollment amount.',
    example: 100,
    minimum: 0,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  minOrderAmount?: number;

  @ApiPropertyOptional({
    description: 'Optional maximum discount amount.',
    example: 50,
    minimum: 0.01,
  })
  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  maxDiscountAmount?: number;

  @ApiPropertyOptional({
    description: 'Maximum total number of uses.',
    example: 100,
    minimum: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  usageLimit?: number;

  @ApiPropertyOptional({
    description: 'Maximum number of uses per user.',
    example: 1,
    minimum: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  usageLimitPerUser?: number;

  @ApiPropertyOptional({
    description:
      'Number of eligible seats that must be purchased for a BOGO promotion.',
    example: 1,
    minimum: 1,
  })
  @ValidateIf(
    (o: CreatePromotionDto) =>
      o.type === PromotionType.BOGO || o.buyQuantity !== undefined,
  )
  @Type(() => Number)
  @IsInt()
  @Min(1)
  buyQuantity?: number;

  @ApiPropertyOptional({
    description:
      'Number of eligible seats that are free for a BOGO promotion.',
    example: 1,
    minimum: 1,
  })
  @ValidateIf(
    (o: CreatePromotionDto) =>
      o.type === PromotionType.BOGO || o.freeQuantity !== undefined,
  )
  @Type(() => Number)
  @IsInt()
  @Min(1)
  freeQuantity?: number;

  @ApiPropertyOptional({
    description: 'Tie-breaking priority. Higher values win ties.',
    example: 10,
    minimum: 0,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  priority?: number;

  @ApiPropertyOptional({
    description: 'Courses, categories, and batches eligible for this promotion.',
    type: PromotionEligibilityDto,
  })
  @IsOptional()
  @ValidateNested()
  @Type(() => PromotionEligibilityDto)
  eligibility?: PromotionEligibilityDto;

  @ApiPropertyOptional({
    description:
      'Participant tiers for GROUP promotions. Required when type is GROUP.',
    type: [PromotionGroupTierDto],
  })
  @ValidateIf(
    (o: CreatePromotionDto) =>
      o.type === PromotionType.GROUP || o.groupTiers !== undefined,
  )
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => PromotionGroupTierDto)
  groupTiers?: PromotionGroupTierDto[];
}
