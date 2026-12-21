import { DiscountSource } from '../enums/discount-source.enum.js';
import { DiscountType } from '../enums/discount-type.enum.js';

export interface DiscountCandidate {
  source: DiscountSource;
  promotionId?: string;
  promotionName: string;
  promotionCode?: string | null;

  discountType: DiscountType;
  discountValue: string | number;

  discountAmount: string;
  priority: number;
  endAt?: Date | null;

  calculationDetails: Record<string, unknown>;
}

export interface DiscountCalculationResult {
  originalAmount: string;
  discountAmount: string;
  finalAmount: string;
  currency: string;

  discountSource: DiscountSource;
  promotionId: string | null;
  promotionName: string | null;
  promotionCode: string | null;

  discountType: DiscountType | null;
  discountValue: string | null;

  calculationDetails: Record<string, unknown>;
}
