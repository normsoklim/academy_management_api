import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, In, Repository } from 'typeorm';
import { Decimal } from 'decimal.js';

import { Batch } from '../../batches/entities/batch.entity.js';
import { Course } from '../../courses/entities/course.entity.js';
import { getAcademyToday } from '../../batches/utils/academy-date.util.js';
import { StudentMembership } from '../../memberships/entities/student-membership.entity.js';
import { MembershipStatus } from '../../memberships/enums/membership-status.enum.js';
import { Promotion } from '../entities/promotion.entity.js';
import { PromotionGroupTier } from '../entities/promotion-group-tier.entity.js';
import { PromotionUsage } from '../entities/promotion-usage.entity.js';
import { PromotionStatus } from '../enums/promotion-status.enum.js';
import { PromotionType } from '../enums/promotion-type.enum.js';
import { PromotionUsageStatus } from '../enums/promotion-usage-status.enum.js';
import { DiscountSource } from '../enums/discount-source.enum.js';
import { DiscountType } from '../enums/discount-type.enum.js';

import {
  DiscountCandidate,
  DiscountCalculationResult,
} from '../interfaces/discount-candidate.interface.js';

/**
 * Membership benefit code that grants the 10% course-enrollment discount.
 *
 * A membership only earns the benefit when its plan includes this active
 * benefit; an active membership without it does not qualify. This keeps the
 * benefit explicit and configurable instead of assuming every active membership
 * automatically discounts course enrollment.
 */
export const COURSE_ENROLLMENT_DISCOUNT_BENEFIT_CODE =
  'COURSE_ENROLLMENT_DISCOUNT';

export interface DiscountCalculationInput {
  userId: string;
  batchId: string;
  promoCode?: string;
  groupParticipantCount?: number;
}

export interface DiscountCalculationContext {
  originalAmount: string;
  currency: string;
  now: Date;

  // Only promotions that have been loaded from the database.
  promotions: Promotion[];

  // Set true only after verifying an active, eligible membership.
  hasEligibleMembership: boolean;

  groupParticipantCount?: number;
}

@Injectable()
export class DiscountCalculationService {
  constructor(
    @InjectRepository(Promotion)
    private readonly promotionRepository: Repository<Promotion>,
    @InjectRepository(PromotionUsage)
    private readonly promotionUsageRepository: Repository<PromotionUsage>,
    @InjectRepository(Batch)
    private readonly batchRepository: Repository<Batch>,
    @InjectRepository(StudentMembership)
    private readonly studentMembershipRepository: Repository<StudentMembership>,
  ) {}

  /**
   * Database-backed preview: loads trusted data, checks eligibility,
   * then calculates the winning discount.
   *
   * Preview does NOT reserve promotion usage. Actual enrollment creation
   * must recalculate the discount inside the enrollment transaction,
   * reserve the promotion usage, and save the discount snapshot.
   */
  async preview(
    input: DiscountCalculationInput,
  ): Promise<DiscountCalculationResult> {
    return this.calculateWithRepositories(
      {
        promotionRepository: this.promotionRepository,
        promotionUsageRepository: this.promotionUsageRepository,
        batchRepository: this.batchRepository,
        studentMembershipRepository: this.studentMembershipRepository,
      },
      input,
    );
  }

  /**
   * Recalculates the winning discount inside the caller's transaction using
   * only trusted database rows. Enrollment creation calls this with the
   * enrollment transaction's `EntityManager` and then reserves the winning
   * promotion usage atomically.
   */
  async calculateForEnrollment(
    manager: EntityManager,
    input: DiscountCalculationInput,
  ): Promise<DiscountCalculationResult> {
    return this.calculateWithRepositories(
      {
        promotionRepository: manager.getRepository(Promotion),
        promotionUsageRepository: manager.getRepository(PromotionUsage),
        batchRepository: manager.getRepository(Batch),
        studentMembershipRepository: manager.getRepository(
          StudentMembership,
        ),
      },
      input,
    );
  }

  private async calculateWithRepositories(
    repositories: {
      promotionRepository: Repository<Promotion>;
      promotionUsageRepository: Repository<PromotionUsage>;
      batchRepository: Repository<Batch>;
      studentMembershipRepository: Repository<StudentMembership>;
    },
    input: DiscountCalculationInput,
  ): Promise<DiscountCalculationResult> {
    const { userId, batchId, promoCode, groupParticipantCount } = input;

    // 1. Load batch with course from the database.
    const batch = await repositories.batchRepository.findOne({
      where: { id: batchId },
      relations: { course: true },
    });

    if (!batch) {
      throw new NotFoundException('Batch not found.');
    }

    const course = batch.course;

    if (!course) {
      throw new NotFoundException('Course not found.');
    }

    // 2. Determine original amount and currency from trusted data.
    // The batch price wins when set; otherwise the course price is used.
    // The currency always comes from the same source as the price.
    const { price: originalAmount, currency } = this.getAvailablePrice(batch);

    if (!originalAmount) {
      throw new BadRequestException('This batch has no price configured.');
    }

    // 3. Load active promotions with their relations.
    const now = new Date();
    const promotions = await repositories.promotionRepository.find({
      where: { status: PromotionStatus.ACTIVE },
      relations: {
        groupTiers: true,
        courses: true,
        categories: true,
        batches: true,
      },
    });

    // 4. Check membership eligibility.
    const hasEligibleMembership = await this.hasActiveMembership(
      repositories.studentMembershipRepository,
      userId,
    );

    // 5. Filter promotions by static eligibility rules.
    const eligiblePromotions = await this.filterEligiblePromotions(
      repositories.promotionUsageRepository,
      promotions,
      course,
      batch,
      originalAmount,
      currency,
      groupParticipantCount,
      userId,
    );

    // 6. Calculate using the pure calculation engine.
    const context: DiscountCalculationContext = {
      originalAmount,
      currency,
      now,
      promotions: eligiblePromotions,
      hasEligibleMembership,
      groupParticipantCount,
    };

    return this.calculate(context, promoCode);
  }

  /**
   * The batch price wins when set; otherwise the course price is used. The
   * currency always comes from the same source as the price.
   */
  private getAvailablePrice(batch: Batch): {
    price: string;
    currency: string;
  } {
    if (batch.price !== null && batch.price !== undefined) {
      return {
        price: batch.price,
        currency: batch.currency,
      };
    }

    return {
      price: batch.course.price,
      currency: batch.course.currency,
    };
  }

  /**
   * Calculate the final price using trusted backend data.
   */
  calculate(
    context: DiscountCalculationContext,
    promoCode?: string,
  ): DiscountCalculationResult {
    let originalAmount: Decimal;

    try {
      originalAmount = new Decimal(context.originalAmount);
    } catch {
      throw new BadRequestException('Invalid original course price.');
    }

    if (!originalAmount.isFinite() || originalAmount.isNegative()) {
      throw new BadRequestException('Invalid original course price.');
    }

    const candidates: DiscountCandidate[] = [];

    // Candidate 1: membership benefit.
    if (context.hasEligibleMembership) {
      const membershipDiscount = originalAmount.mul(10).div(100);

      candidates.push({
        source: DiscountSource.MEMBERSHIP,
        promotionName: 'Membership benefit',
        discountType: DiscountType.PERCENTAGE,
        discountValue: 10,
        discountAmount: this.money(membershipDiscount, context.currency),
        priority: 0,
        calculationDetails: {
          rule: 'MEMBERSHIP_10_PERCENT',
          percentage: 10,
        },
      });
    }

    // Candidate 2: eligible promotions.
    for (const promotion of context.promotions) {
      if (!this.isPromotionActive(promotion, context.now)) {
        continue;
      }

      if (!this.matchesPromoCode(promotion, promoCode)) {
        continue;
      }

      const candidate = this.calculatePromotionCandidate(
        promotion,
        originalAmount,
        context,
      );

      if (candidate) {
        candidates.push(candidate);
      }
    }

    // Select exactly one winning discount.
    const winner = this.selectWinner(candidates);

    const discountAmount = winner
      ? new Decimal(winner.discountAmount)
      : new Decimal(0);

    const finalAmount = Decimal.max(originalAmount.minus(discountAmount), 0);

    return {
      originalAmount: this.money(originalAmount, context.currency),
      discountAmount: this.money(discountAmount, context.currency),
      finalAmount: this.money(finalAmount, context.currency),
      currency: context.currency,

      discountSource: winner?.source ?? DiscountSource.NONE,
      promotionId: winner?.promotionId ?? null,
      promotionName: winner?.promotionName ?? null,
      promotionCode: winner?.promotionCode ?? null,

      discountType: winner?.discountType ?? null,
      discountValue: winner ? String(winner.discountValue) : null,

      calculationDetails: {
        rule: 'HIGHEST_DISCOUNT_WINS',
        stacking: false,
        selected: winner?.calculationDetails ?? null,
        candidates: candidates.map((candidate) => ({
          source: candidate.source,
          promotionId: candidate.promotionId ?? null,
          discountAmount: candidate.discountAmount,
        })),
      },
    };
  }

  /**
   * Filter promotions by static eligibility rules (course, category, batch,
   * currency, minimum order amount, minimum quantity, usage limits).
   * Promo code matching is intentionally NOT done here: automatic promotions
   * must remain eligible even when a promo code is entered.
   */
  private async filterEligiblePromotions(
    usageRepository: Repository<PromotionUsage>,
    promotions: Promotion[],
    course: Course,
    batch: Batch,
    originalAmount: string,
    currency: string,
    groupParticipantCount?: number,
    userId?: string,
  ): Promise<Promotion[]> {
    const eligible: Promotion[] = [];
    const normalizedCurrency = currency.toUpperCase();

    for (const promotion of promotions) {
      // Course restriction: if the promotion lists courses, the batch's course
      // must be among them.
      if (
        promotion.courses &&
        promotion.courses.length > 0 &&
        !promotion.courses.some((item) => item.courseId === course.id)
      ) {
        continue;
      }

      // Category restriction: if the promotion lists categories, the course's
      // category must be among them.
      if (
        promotion.categories &&
        promotion.categories.length > 0 &&
        !promotion.categories.some(
          (item) => item.categoryId === course.categoryId,
        )
      ) {
        continue;
      }

      // Batch restriction: if the promotion lists batches, this batch must be
      // among them.
      if (
        promotion.batches &&
        promotion.batches.length > 0 &&
        !promotion.batches.some((item) => item.batchId === batch.id)
      ) {
        continue;
      }

      // Currency compatibility.
      if (
        promotion.currency &&
        promotion.currency.trim().toUpperCase() !== normalizedCurrency
      ) {
        continue;
      }

      // Minimum order amount.
      if (
        promotion.minOrderAmount !== null &&
        promotion.minOrderAmount !== undefined &&
        new Decimal(originalAmount).lessThan(
          new Decimal(promotion.minOrderAmount),
        )
      ) {
        continue;
      }

      // Minimum quantity (defaults to a single enrollment).
      if (promotion.minQuantity !== null && promotion.minQuantity !== undefined) {
        const quantity = groupParticipantCount ?? 1;

        if (quantity < promotion.minQuantity) {
          continue;
        }
      }

      // Total usage limit.
      if (promotion.usageLimit !== null && promotion.usageLimit !== undefined) {
        const totalUsage = await usageRepository.count({
          where: {
            promotionId: promotion.id,
            status: In([
              PromotionUsageStatus.RESERVED,
              PromotionUsageStatus.APPLIED,
            ]),
          },
        });

        if (totalUsage >= promotion.usageLimit) {
          continue;
        }
      }

      // Per-user usage limit.
      if (
        promotion.usageLimitPerUser !== null &&
        promotion.usageLimitPerUser !== undefined &&
        userId
      ) {
        const userUsage = await usageRepository.count({
          where: {
            promotionId: promotion.id,
            userId,
            status: In([
              PromotionUsageStatus.RESERVED,
              PromotionUsageStatus.APPLIED,
            ]),
          },
        });

        if (userUsage >= promotion.usageLimitPerUser) {
          continue;
        }
      }

      eligible.push(promotion);
    }

    return eligible;
  }

  /**
   * Verify that the authenticated user has an active, eligible membership.
   * Lifetime memberships have a null end date and remain eligible.
   */
  private async hasActiveMembership(
    membershipRepository: Repository<StudentMembership>,
    userId: string,
  ): Promise<boolean> {
    const today = getAcademyToday();

    // Load the active membership together with its plan benefits so the
    // course-enrollment discount can be verified explicitly. An active
    // membership whose plan does not include the course-enrollment benefit does
    // not qualify for the 10% discount.
    const activeMemberships = await membershipRepository
      .createQueryBuilder('membership')
      .innerJoin('membership.student', 'student')
      .innerJoin('membership.plan', 'plan')
      .innerJoin('plan.planBenefits', 'planBenefit')
      .innerJoin('planBenefit.benefit', 'benefit')
      .where('student.userId = :userId', { userId })
      .andWhere('membership.status = :status', {
        status: MembershipStatus.ACTIVE,
      })
      .andWhere('(membership.endDate IS NULL OR membership.endDate >= :today)', {
        today,
      })
      .andWhere('benefit.isActive = :isActive', { isActive: true })
      .getMany();

    return activeMemberships.some((membership) =>
      (membership.plan?.planBenefits ?? []).some((planBenefit) => {
        const benefit = planBenefit.benefit as
          | { code?: string | null; isActive?: boolean }
          | undefined;

        return (
          benefit?.code === COURSE_ENROLLMENT_DISCOUNT_BENEFIT_CODE &&
          benefit.isActive !== false
        );
      }),
    );
  }

  private calculatePromotionCandidate(
    promotion: Promotion,
    originalAmount: Decimal,
    context: DiscountCalculationContext,
  ): DiscountCandidate | null {
    let discount = new Decimal(0);
    let effectiveDiscountType = promotion.discountType;
    let effectiveDiscountValue = promotion.discountValue;
    let matchedTier: PromotionGroupTier | null = null;

    switch (promotion.type) {
      case PromotionType.PERCENTAGE: {
        if (
          promotion.discountType !== DiscountType.PERCENTAGE ||
          promotion.discountValue === null
        ) {
          return null;
        }

        discount = originalAmount.mul(promotion.discountValue).div(100);
        break;
      }

      case PromotionType.EARLY_BIRD: {
        if (promotion.discountValue === null) {
          return null;
        }

        if (promotion.discountType === DiscountType.PERCENTAGE) {
          discount = originalAmount.mul(promotion.discountValue).div(100);
        } else if (promotion.discountType === DiscountType.FIXED_AMOUNT) {
          discount = new Decimal(promotion.discountValue);
        } else {
          return null;
        }

        break;
      }

      case PromotionType.FIXED_AMOUNT: {
        if (
          promotion.discountType !== DiscountType.FIXED_AMOUNT ||
          promotion.discountValue === null
        ) {
          return null;
        }

        discount = new Decimal(promotion.discountValue);
        break;
      }

      case PromotionType.GROUP: {
        const tier = this.findGroupTier(
          promotion.groupTiers ?? [],
          context.groupParticipantCount,
        );

        if (!tier) {
          return null;
        }

        if (tier.discountType === DiscountType.PERCENTAGE) {
          discount = originalAmount.mul(tier.discountValue).div(100);
        } else if (tier.discountType === DiscountType.FIXED_AMOUNT) {
          discount = new Decimal(tier.discountValue);
        } else {
          return null;
        }

        effectiveDiscountType = tier.discountType;
        effectiveDiscountValue = String(tier.discountValue);
        matchedTier = tier;
        break;
      }

      case PromotionType.BOGO: {
        // Do not apply BOGO until its seat-selection and
        // free-seat rules are explicitly finalized.
        return null;
      }

      default:
        return null;
    }

    if (!discount.isFinite() || discount.isNegative()) {
      return null;
    }

    if (promotion.maxDiscountAmount !== null) {
      discount = Decimal.min(
        discount,
        new Decimal(promotion.maxDiscountAmount),
      );
    }

    discount = Decimal.min(discount, originalAmount);

    return {
      source: DiscountSource.PROMOTION,
      promotionId: promotion.id,
      promotionName: promotion.name,
      promotionCode: promotion.code ?? null,

      discountType: effectiveDiscountType,
      discountValue: effectiveDiscountValue ?? '0',

      discountAmount: this.money(discount, context.currency),
      priority: promotion.priority ?? 0,
      endAt: promotion.endAt ?? null,

      calculationDetails: {
        promotionType: promotion.type,
        promotionId: promotion.id,
        ...(matchedTier
          ? {
              groupTier: {
                minParticipants: matchedTier.minParticipants,
                maxParticipants: matchedTier.maxParticipants,
                discountType: matchedTier.discountType,
                discountValue: String(matchedTier.discountValue),
              },
            }
          : {}),
      },
    };
  }

  private isPromotionActive(promotion: Promotion, now: Date): boolean {
    if (promotion.status !== PromotionStatus.ACTIVE) {
      return false;
    }

    if (promotion.startAt && new Date(promotion.startAt) > now) {
      return false;
    }

    if (promotion.endAt && new Date(promotion.endAt) <= now) {
      return false;
    }

    return true;
  }

  private matchesPromoCode(
    promotion: Promotion,
    requestedCode?: string,
  ): boolean {
    const promotionCode = promotion.code?.trim().toUpperCase();

    // Automatic promotion: always consider it.
    if (!promotionCode) {
      return true;
    }

    // Code-based promotion: require the exact code.
    const inputCode = requestedCode?.trim().toUpperCase();

    return Boolean(inputCode && inputCode === promotionCode);
  }

  private findGroupTier(
    tiers: PromotionGroupTier[],
    participantCount?: number,
  ): PromotionGroupTier | null {
    if (!participantCount || participantCount < 2) {
      return null;
    }

    return (
      tiers.find((tier) => {
        const minimum = Number(tier.minParticipants);
        const maximum =
          tier.maxParticipants == null
            ? Number.POSITIVE_INFINITY
            : Number(tier.maxParticipants);

        return participantCount >= minimum && participantCount <= maximum;
      }) ?? null
    );
  }

  private selectWinner(
    candidates: DiscountCandidate[],
  ): DiscountCandidate | null {
    if (candidates.length === 0) {
      return null;
    }

    return [...candidates].sort((a, b) => {
      const amountA = new Decimal(a.discountAmount);
      const amountB = new Decimal(b.discountAmount);

      // 1. Highest monetary saving.
      const amountComparison = amountB.comparedTo(amountA);

      if (amountComparison !== 0) {
        return amountComparison;
      }

      // 2. Higher configured priority.
      if (a.priority !== b.priority) {
        return b.priority - a.priority;
      }

      // 3. Earlier expiry wins when the savings and priority tie.
      const expiryA = a.endAt?.getTime() ?? Number.MAX_SAFE_INTEGER;
      const expiryB = b.endAt?.getTime() ?? Number.MAX_SAFE_INTEGER;

      return expiryA - expiryB;
    })[0];
  }

  private money(amount: Decimal, currency: string): string {
    // USD: 2 decimal places. KHR: whole Riel.
    const decimalPlaces = currency.toUpperCase() === 'KHR' ? 0 : 2;

    return amount
      .toDecimalPlaces(decimalPlaces, Decimal.ROUND_HALF_UP)
      .toFixed(decimalPlaces);
  }
}
