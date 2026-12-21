import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  Min,
  Validate,
} from 'class-validator';

import { DiscountType } from '../enums/discount-type.enum.js';
import {
  GroupTierDiscountValueConstraint,
  GroupTierRangeConstraint,
} from './promotion-validators.js';

export class PromotionGroupTierDto {
  @ApiProperty({
    description: 'Minimum number of eligible participants for this tier.',
    example: 3,
    minimum: 2,
  })
  @Type(() => Number)
  @IsInt()
  @Min(2)
  minParticipants: number;

  @ApiPropertyOptional({
    description:
      'Maximum number of eligible participants for this tier. Omit for an open-ended tier.',
    example: 5,
    minimum: 2,
    nullable: true,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(2)
  @Validate(GroupTierRangeConstraint)
  maxParticipants?: number | null;

  @ApiProperty({
    description: 'How the tier discount is calculated.',
    enum: [DiscountType.PERCENTAGE, DiscountType.FIXED_AMOUNT],
    example: DiscountType.PERCENTAGE,
  })
  @IsIn([DiscountType.PERCENTAGE, DiscountType.FIXED_AMOUNT])
  discountType: DiscountType;

  @ApiProperty({
    description:
      'Discount value for the tier. Percentages must not exceed 100.',
    example: 5,
    minimum: 0.01,
  })
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Validate(GroupTierDiscountValueConstraint)
  discountValue: number;
}
