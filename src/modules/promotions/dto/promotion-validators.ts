import {
  ValidationArguments,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';

import { DiscountType } from '../enums/discount-type.enum.js';
import { PromotionType } from '../enums/promotion-type.enum.js';

interface PromotionDiscountShape {
  type?: PromotionType;
  discountType?: DiscountType;
  discountValue?: number;
}

interface PromotionDateRangeShape {
  startAt?: string;
  endAt?: string;
}

interface GroupTierShape {
  minParticipants?: number;
  maxParticipants?: number;
  discountType?: DiscountType;
  discountValue?: number;
}

/**
 * Percentage discounts cannot exceed 100%. Fixed-amount and BOGO promotions
 * are not constrained here because their value is validated by the service
 * against the eligible price and currency.
 */
@ValidatorConstraint({ name: 'promotionDiscountValue', async: false })
export class PromotionDiscountValueConstraint
  implements ValidatorConstraintInterface
{
  validate(value: unknown, args: ValidationArguments): boolean {
    const dto = args.object as PromotionDiscountShape;

    if (dto.discountType !== DiscountType.PERCENTAGE) {
      return true;
    }

    if (value === undefined || value === null) {
      return true;
    }

    return Number(value) <= 100;
  }

  defaultMessage(): string {
    return 'discountValue must not exceed 100 for percentage discounts.';
  }
}

/**
 * A promotion must end after it starts. The service re-checks the merged
 * values on update, so this constraint only runs when both dates are present.
 */
@ValidatorConstraint({ name: 'promotionDateRange', async: false })
export class PromotionDateRangeConstraint
  implements ValidatorConstraintInterface
{
  validate(_value: unknown, args: ValidationArguments): boolean {
    const dto = args.object as PromotionDateRangeShape;

    if (!dto.startAt || !dto.endAt) {
      return true;
    }

    const start = new Date(dto.startAt).getTime();
    const end = new Date(dto.endAt).getTime();

    if (Number.isNaN(start) || Number.isNaN(end)) {
      return true;
    }

    return end > start;
  }

  defaultMessage(): string {
    return 'endAt must be after startAt.';
  }
}

/**
 * The promotion type describes when or how a promotion is offered, while
 * discountType describes how the saving is calculated. Keep the two aligned
 * so the calculation engine never receives an ambiguous configuration.
 */
@ValidatorConstraint({ name: 'promotionTypeDiscountType', async: false })
export class PromotionTypeDiscountTypeConstraint
  implements ValidatorConstraintInterface
{
  validate(value: unknown, args: ValidationArguments): boolean {
    const dto = args.object as PromotionDiscountShape;

    if (!dto.type || !value) {
      return true;
    }

    switch (dto.type) {
      case PromotionType.PERCENTAGE:
        return value === DiscountType.PERCENTAGE;
      case PromotionType.FIXED_AMOUNT:
        return value === DiscountType.FIXED_AMOUNT;
      case PromotionType.BOGO:
        return value === DiscountType.BOGO;
      case PromotionType.EARLY_BIRD:
        return (
          value === DiscountType.PERCENTAGE ||
          value === DiscountType.FIXED_AMOUNT
        );
      case PromotionType.GROUP:
        return value === DiscountType.NONE;
      default:
        return true;
    }
  }

  defaultMessage(args: ValidationArguments): string {
    const dto = args.object as PromotionDiscountShape;
    return `discountType is not compatible with promotion type ${dto.type}.`;
  }
}

/**
 * Group tier percentage discounts cannot exceed 100%.
 */
@ValidatorConstraint({ name: 'groupTierDiscountValue', async: false })
export class GroupTierDiscountValueConstraint
  implements ValidatorConstraintInterface
{
  validate(value: unknown, args: ValidationArguments): boolean {
    const dto = args.object as GroupTierShape;

    if (dto.discountType !== DiscountType.PERCENTAGE) {
      return true;
    }

    if (value === undefined || value === null) {
      return true;
    }

    return Number(value) <= 100;
  }

  defaultMessage(): string {
    return 'discountValue must not exceed 100 for percentage discounts.';
  }
}

/**
 * A group tier's maximum participant count cannot be lower than its minimum.
 */
@ValidatorConstraint({ name: 'groupTierRange', async: false })
export class GroupTierRangeConstraint
  implements ValidatorConstraintInterface
{
  validate(value: unknown, args: ValidationArguments): boolean {
    const dto = args.object as GroupTierShape;

    if (value === undefined || value === null) {
      return true;
    }

    if (dto.minParticipants === undefined || dto.minParticipants === null) {
      return true;
    }

    return Number(value) >= Number(dto.minParticipants);
  }

  defaultMessage(): string {
    return 'maxParticipants must be greater than or equal to minParticipants.';
  }
}
