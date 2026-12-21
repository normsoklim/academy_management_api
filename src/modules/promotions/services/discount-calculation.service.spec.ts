import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { EntityManager, Repository } from 'typeorm';

import { Batch } from '../../batches/entities/batch.entity.js';
import { Course } from '../../courses/entities/course.entity.js';
import { CourseCurrency } from '../../courses/enums/course-currency.enum.js';
import { StudentMembership } from '../../memberships/entities/student-membership.entity.js';
import { DiscountCalculationService } from './discount-calculation.service.js';
import {
  COURSE_ENROLLMENT_DISCOUNT_BENEFIT_CODE,
  type DiscountCalculationContext,
} from './discount-calculation.service.js';
import { Promotion } from '../entities/promotion.entity.js';
import { PromotionGroupTier } from '../entities/promotion-group-tier.entity.js';
import { PromotionUsage } from '../entities/promotion-usage.entity.js';
import { DiscountSource } from '../enums/discount-source.enum.js';
import { DiscountType } from '../enums/discount-type.enum.js';
import { PromotionStatus } from '../enums/promotion-status.enum.js';
import { PromotionType } from '../enums/promotion-type.enum.js';

const NOW = new Date('2026-12-21T10:00:00.000Z');
const PROMOTION_ID_A = '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e5f801';
const PROMOTION_ID_B = '2a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c02';
const COURSE_ID = '3b9c8d7e-6f5a-4b4c-9d3e-2f1a0b9c8d03';
const CATEGORY_ID = '4c0d9e8f-7a6b-4c5d-8e4f-3a2b1c0d9e04';
const BATCH_ID = '5d1e0f9a-8b7c-4d6e-9f5a-4b3c2d1e0f05';
const USER_ID = '6e2f1a0b-9c8d-4e7f-8a6b-5c4d3e2f1a06';

function buildPromotion(overrides: Partial<Promotion> = {}): Promotion {
  return {
    id: PROMOTION_ID_A,
    name: 'Promotion A',
    code: null,
    description: null,
    type: PromotionType.PERCENTAGE,
    discountType: DiscountType.PERCENTAGE,
    discountValue: '10.00',
    currency: 'USD',
    startAt: new Date('2026-12-01T00:00:00.000Z'),
    endAt: new Date('2027-01-31T23:59:59.000Z'),
    minQuantity: null,
    minOrderAmount: null,
    maxDiscountAmount: null,
    usageLimit: null,
    usageLimitPerUser: null,
    buyQuantity: null,
    freeQuantity: null,
    priority: 0,
    status: PromotionStatus.ACTIVE,
    createdBy: null,
    creator: null,
    updatedBy: null,
    updater: null,
    courses: [],
    categories: [],
    batches: [],
    groupTiers: [],
    usages: [],
    snapshots: [],
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
    updatedAt: new Date('2026-12-01T00:00:00.000Z'),
    deletedAt: null,
    ...overrides,
  };
}

function buildTier(
  overrides: Partial<PromotionGroupTier> = {},
): PromotionGroupTier {
  return {
    id: '7f3a2b1c-0d9e-4f8a-9b7c-6d5e4f3a2b07',
    promotionId: PROMOTION_ID_A,
    promotion: undefined as never,
    minParticipants: 2,
    maxParticipants: 5,
    discountType: DiscountType.PERCENTAGE,
    discountValue: '5.00',
    createdAt: new Date('2026-12-01T00:00:00.000Z'),
    ...overrides,
  };
}

function buildContext(
  overrides: Partial<DiscountCalculationContext> = {},
): DiscountCalculationContext {
  return {
    originalAmount: '200.00',
    currency: 'USD',
    now: NOW,
    promotions: [],
    hasEligibleMembership: false,
    ...overrides,
  };
}

function createService() {
  return new DiscountCalculationService(
    {} as Repository<Promotion>,
    {} as Repository<PromotionUsage>,
    {} as Repository<Batch>,
    {} as Repository<StudentMembership>,
  );
}

describe('DiscountCalculationService.calculate', () => {
  const service = createService();

  it('charges the full course price when no discount is eligible', () => {
    const result = service.calculate(buildContext());

    expect(result).toMatchObject({
      originalAmount: '200.00',
      discountAmount: '0.00',
      finalAmount: '200.00',
      currency: 'USD',
      discountSource: 'NONE',
      promotionId: null,
      promotionName: null,
      promotionCode: null,
      discountType: null,
      discountValue: null,
    });
    expect(result.calculationDetails.candidates).toEqual([]);
  });

  it('applies the 10% membership benefit when only membership is eligible', () => {
    const result = service.calculate(
      buildContext({ hasEligibleMembership: true }),
    );

    expect(result).toMatchObject({
      originalAmount: '200.00',
      discountAmount: '20.00',
      finalAmount: '180.00',
      discountSource: DiscountSource.MEMBERSHIP,
      promotionName: 'Membership benefit',
      discountType: DiscountType.PERCENTAGE,
      discountValue: '10',
    });
  });

  it('selects a promotion that saves more than membership', () => {
    const promotion = buildPromotion({
      type: PromotionType.PERCENTAGE,
      discountType: DiscountType.PERCENTAGE,
      discountValue: '15.00',
      name: '15% off',
    });

    const result = service.calculate(
      buildContext({
        hasEligibleMembership: true,
        promotions: [promotion],
      }),
    );

    expect(result.discountSource).toBe(DiscountSource.PROMOTION);
    expect(result.promotionId).toBe(PROMOTION_ID_A);
    expect(result.discountAmount).toBe('30.00');
    expect(result.finalAmount).toBe('170.00');
  });

  it('keeps membership when it saves more than the promotion', () => {
    const promotion = buildPromotion({
      discountType: DiscountType.PERCENTAGE,
      discountValue: '5.00',
    });

    const result = service.calculate(
      buildContext({
        hasEligibleMembership: true,
        promotions: [promotion],
      }),
    );

    expect(result.discountSource).toBe(DiscountSource.MEMBERSHIP);
    expect(result.discountAmount).toBe('20.00');
    expect(result.finalAmount).toBe('180.00');
  });

  it('selects the higher saving between two promotions and never stacks', () => {
    const promotionA = buildPromotion({
      id: PROMOTION_ID_A,
      name: 'Promotion A',
      discountValue: '15.00',
    });
    const promotionB = buildPromotion({
      id: PROMOTION_ID_B,
      name: 'Promotion B',
      discountValue: '50.00',
    });

    const result = service.calculate(
      buildContext({
        hasEligibleMembership: true,
        promotions: [promotionA, promotionB],
      }),
    );

    expect(result.discountSource).toBe(DiscountSource.PROMOTION);
    expect(result.promotionId).toBe(PROMOTION_ID_B);
    expect(result.promotionName).toBe('Promotion B');
    expect(result.discountAmount).toBe('100.00');
    expect(result.finalAmount).toBe('100.00');

    const candidates = result.calculationDetails.candidates as Array<{
      source: string;
      discountAmount: string;
    }>;

    expect(candidates).toHaveLength(3);
  });

  it('uses configured priority to break equal savings', () => {
    const lowPriority = buildPromotion({
      id: PROMOTION_ID_A,
      name: 'Low priority',
      priority: 1,
    });
    const highPriority = buildPromotion({
      id: PROMOTION_ID_B,
      name: 'High priority',
      priority: 5,
    });

    const result = service.calculate(
      buildContext({ promotions: [lowPriority, highPriority] }),
    );

    expect(result.promotionId).toBe(PROMOTION_ID_B);
    expect(result.promotionName).toBe('High priority');
  });

  it('ignores an expired promotion', () => {
    const expired = buildPromotion({
      endAt: new Date('2026-12-20T23:59:59.000Z'),
    });

    const result = service.calculate(
      buildContext({ promotions: [expired] }),
    );

    expect(result.discountSource).toBe('NONE');
    expect(result.discountAmount).toBe('0.00');
    expect(result.finalAmount).toBe('200.00');
  });

  it('rejects a code-based promotion when the promo code does not match', () => {
    const coded = buildPromotion({
      code: 'WELCOME10',
      discountValue: '20.00',
    });

    const result = service.calculate(
      buildContext({ promotions: [coded] }),
      'WRONGCODE',
    );

    expect(result.discountSource).toBe('NONE');
    expect(result.finalAmount).toBe('200.00');
  });

  it('evaluates automatic and code-based promotions together', () => {
    const automatic = buildPromotion({
      id: PROMOTION_ID_A,
      name: 'Automatic 10%',
      code: null,
      discountValue: '10.00',
    });
    const coded = buildPromotion({
      id: PROMOTION_ID_B,
      name: 'Welcome 15%',
      code: 'WELCOME15',
      discountValue: '15.00',
    });

    const result = service.calculate(
      buildContext({ promotions: [automatic, coded] }),
      ' welcome15 ',
    );

    expect(result.promotionId).toBe(PROMOTION_ID_B);
    expect(result.discountAmount).toBe('30.00');
    expect(result.finalAmount).toBe('170.00');

    const candidates = result.calculationDetails.candidates as Array<{
      source: string;
      promotionId: string | null;
      discountAmount: string;
    }>;

    expect(candidates).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          promotionId: PROMOTION_ID_A,
          discountAmount: '20.00',
        }),
        expect.objectContaining({
          promotionId: PROMOTION_ID_B,
          discountAmount: '30.00',
        }),
      ]),
    );
    expect(candidates).toHaveLength(2);
  });

  it('caps the discount at the course price so the final price never goes below zero', () => {
    const fixed = buildPromotion({
      type: PromotionType.FIXED_AMOUNT,
      discountType: DiscountType.FIXED_AMOUNT,
      discountValue: '500.00',
    });

    const result = service.calculate(
      buildContext({ promotions: [fixed] }),
    );

    expect(result.discountAmount).toBe('200.00');
    expect(result.finalAmount).toBe('0.00');
  });

  it('does not apply BOGO promotions yet', () => {
    const bogo = buildPromotion({
      type: PromotionType.BOGO,
      discountType: DiscountType.BOGO,
      discountValue: null,
      buyQuantity: 1,
      freeQuantity: 1,
    });

    const result = service.calculate(
      buildContext({ promotions: [bogo] }),
    );

    expect(result.discountSource).toBe('NONE');
    expect(result.discountAmount).toBe('0.00');
    expect(result.finalAmount).toBe('200.00');
  });

  it('selects the matching group tier and uses its discount rule', () => {
    const group = buildPromotion({
      type: PromotionType.GROUP,
      discountType: DiscountType.NONE,
      discountValue: null,
      name: 'Group discount',
      groupTiers: [
        buildTier({
          minParticipants: 2,
          maxParticipants: 5,
          discountType: DiscountType.PERCENTAGE,
          discountValue: '5.00',
        }),
        buildTier({
          minParticipants: 6,
          maxParticipants: null,
          discountType: DiscountType.PERCENTAGE,
          discountValue: '20.00',
        }),
      ],
    });

    const result = service.calculate(
      buildContext({
        promotions: [group],
        groupParticipantCount: 7,
      }),
    );

    expect(result.discountSource).toBe(DiscountSource.PROMOTION);
    expect(result.promotionName).toBe('Group discount');
    expect(result.discountType).toBe(DiscountType.PERCENTAGE);
    expect(result.discountValue).toBe('20.00');
    expect(result.discountAmount).toBe('40.00');
    expect(result.finalAmount).toBe('160.00');
  });

  it('does not apply a group promotion when no tier matches', () => {
    const group = buildPromotion({
      type: PromotionType.GROUP,
      discountType: DiscountType.NONE,
      discountValue: null,
      groupTiers: [
        buildTier({
          minParticipants: 6,
          maxParticipants: null,
          discountType: DiscountType.PERCENTAGE,
          discountValue: '20.00',
        }),
      ],
    });

    const result = service.calculate(
      buildContext({ promotions: [group], groupParticipantCount: 3 }),
    );

    expect(result.discountSource).toBe('NONE');
  });

  it('applies fixed-amount early-bird promotions', () => {
    const earlyBird = buildPromotion({
      type: PromotionType.EARLY_BIRD,
      discountType: DiscountType.FIXED_AMOUNT,
      discountValue: '25.00',
      name: 'Early bird $25 off',
    });

    const result = service.calculate(
      buildContext({ promotions: [earlyBird] }),
    );

    expect(result.discountSource).toBe(DiscountSource.PROMOTION);
    expect(result.discountAmount).toBe('25.00');
    expect(result.finalAmount).toBe('175.00');
    expect(result.discountType).toBe(DiscountType.FIXED_AMOUNT);
    expect(result.discountValue).toBe('25.00');
  });

  it('applies maximum discount caps', () => {
    const capped = buildPromotion({
      discountValue: '50.00',
      maxDiscountAmount: '30.00',
    });

    const result = service.calculate(
      buildContext({ promotions: [capped] }),
    );

    expect(result.discountAmount).toBe('30.00');
    expect(result.finalAmount).toBe('170.00');
  });

  it('rounds KHR to whole Riel', () => {
    const result = service.calculate(
      buildContext({
        originalAmount: '100000.00',
        currency: 'KHR',
        hasEligibleMembership: true,
      }),
    );

    expect(result.originalAmount).toBe('100000');
    expect(result.discountAmount).toBe('10000');
    expect(result.finalAmount).toBe('90000');
    expect(result.currency).toBe('KHR');
  });

  it('rejects an invalid original price', () => {
    expect(() =>
      service.calculate(buildContext({ originalAmount: '-10.00' })),
    ).toThrow(BadRequestException);

    expect(() =>
      service.calculate(buildContext({ originalAmount: 'not-a-price' })),
    ).toThrow(BadRequestException);
  });
});

function createMembershipQueryBuilder(results: StudentMembership[]) {
  const builder = {
    innerJoin: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    getMany: vi.fn().mockResolvedValue(results),
  };

  return builder;
}

function buildMembershipWithBenefit(): StudentMembership {
  return {
    id: 'membership-1',
    status: 'ACTIVE',
    endDate: null,
    plan: {
      planBenefits: [
        {
          benefit: {
            code: COURSE_ENROLLMENT_DISCOUNT_BENEFIT_CODE,
            isActive: true,
          },
        },
      ],
    },
  } as unknown as StudentMembership;
}

function buildMembershipWithoutBenefit(): StudentMembership {
  return {
    id: 'membership-2',
    status: 'ACTIVE',
    endDate: null,
    plan: {
      planBenefits: [
        {
          benefit: {
            code: 'EVENT_ACCESS',
            isActive: true,
          },
        },
      ],
    },
  } as unknown as StudentMembership;
}

describe('DiscountCalculationService.preview', () => {
  function setupPreview(options: {
    batch?: Partial<Batch> | null;
    course?: Partial<Course>;
    promotions?: Promotion[];
    membership?: StudentMembership | null;
    usageCount?: number;
  } = {}) {
    const course: Course = {
      id: COURSE_ID,
      categoryId: CATEGORY_ID,
      price: '200.00',
      currency: CourseCurrency.USD,
      ...options.course,
    } as Course;

    const batch =
      options.batch === null
        ? null
        : ({
            id: BATCH_ID,
            courseId: COURSE_ID,
            price: null,
            currency: 'USD',
            ...options.batch,
          } as Batch);

    if (batch && !batch.course) {
      batch.course = course;
    }

    const promotionRepository = {
      find: vi.fn().mockResolvedValue(options.promotions ?? []),
    };
    const usageRepository = {
      count: vi.fn().mockResolvedValue(options.usageCount ?? 0),
    };
    const batchRepository = {
      findOne: vi.fn().mockResolvedValue(batch),
    };
    const membershipQueryBuilder = createMembershipQueryBuilder(
      options.membership ? [options.membership] : [],
    );
    const membershipRepository = {
      createQueryBuilder: vi.fn(() => membershipQueryBuilder),
    };

    const service = new DiscountCalculationService(
      promotionRepository as unknown as Repository<Promotion>,
      usageRepository as unknown as Repository<PromotionUsage>,
      batchRepository as unknown as Repository<Batch>,
      membershipRepository as unknown as Repository<StudentMembership>,
    );

    return {
      service,
      promotionRepository,
      usageRepository,
      batchRepository,
      membershipRepository,
      membershipQueryBuilder,
    };
  }

  it('loads the price and currency from the batch when the batch overrides the course price', async () => {
    const { service } = setupPreview({
      batch: { price: '150.00', currency: 'KHR' },
      course: { price: '200.00', currency: CourseCurrency.USD },
    });

    const result = await service.preview({
      userId: USER_ID,
      batchId: BATCH_ID,
    });

    expect(result.originalAmount).toBe('150');
    expect(result.currency).toBe('KHR');
    expect(result.finalAmount).toBe('150');
  });

  it('uses the course price and currency when the batch has no price override', async () => {
    const { service } = setupPreview({
      batch: { price: null, currency: 'USD' },
      course: { price: '100000.00', currency: CourseCurrency.KHR },
    });

    const result = await service.preview({
      userId: USER_ID,
      batchId: BATCH_ID,
    });

    expect(result.originalAmount).toBe('100000');
    expect(result.currency).toBe('KHR');
  });

  it('throws NotFoundException when the batch does not exist', async () => {
    const { service } = setupPreview({ batch: null });

    await expect(
      service.preview({ userId: USER_ID, batchId: BATCH_ID }),
    ).rejects.toThrow(NotFoundException);
  });

  it('applies membership when the user has an active membership with the course-enrollment benefit', async () => {
    const { service, membershipQueryBuilder } = setupPreview({
      membership: buildMembershipWithBenefit(),
    });

    const result = await service.preview({
      userId: USER_ID,
      batchId: BATCH_ID,
    });

    expect(result.discountSource).toBe(DiscountSource.MEMBERSHIP);
    expect(result.discountAmount).toBe('20.00');
    expect(membershipQueryBuilder.where).toHaveBeenCalledWith(
      'student.userId = :userId',
      { userId: USER_ID },
    );
  });

  it('does not apply membership when the plan lacks the course-enrollment benefit', async () => {
    const { service } = setupPreview({
      membership: buildMembershipWithoutBenefit(),
    });

    const result = await service.preview({
      userId: USER_ID,
      batchId: BATCH_ID,
    });

    expect(result.discountSource).toBe('NONE');
    expect(result.discountAmount).toBe('0.00');
    expect(result.finalAmount).toBe('200.00');
  });

  it('rejects promotions whose course, category, or batch restrictions do not match', async () => {
    const disallowed = [
      buildPromotion({
        id: PROMOTION_ID_A,
        courses: [{ courseId: 'other-course' } as never],
      }),
      buildPromotion({
        id: PROMOTION_ID_B,
        categories: [{ categoryId: 'other-category' } as never],
      }),
      buildPromotion({
        id: '8a4b3c2d-1e0f-4a9b-8c6d-7e6f5a4b3c08',
        batches: [{ batchId: 'other-batch' } as never],
      }),
    ];

    const { service } = setupPreview({ promotions: disallowed });

    const result = await service.preview({
      userId: USER_ID,
      batchId: BATCH_ID,
    });

    expect(result.discountSource).toBe('NONE');
    expect(result.finalAmount).toBe('200.00');
  });

  it('rejects promotions with currency mismatch, unmet minimum amount, or unmet minimum quantity', async () => {
    const ineligible = [
      buildPromotion({ id: PROMOTION_ID_A, currency: 'KHR' }),
      buildPromotion({
        id: PROMOTION_ID_B,
        minOrderAmount: '300.00',
      }),
      buildPromotion({
        id: '8a4b3c2d-1e0f-4a9b-8c6d-7e6f5a4b3c08',
        minQuantity: 3,
      }),
    ];

    const { service } = setupPreview({ promotions: ineligible });

    const result = await service.preview({
      userId: USER_ID,
      batchId: BATCH_ID,
    });

    expect(result.discountSource).toBe('NONE');
    expect(result.finalAmount).toBe('200.00');
  });

  it('rejects promotions that reached total or per-user usage limits', async () => {
    const promotion = buildPromotion({
      usageLimit: 2,
      usageLimitPerUser: 1,
    });

    const { service, usageRepository } = setupPreview({
      promotions: [promotion],
      usageCount: 2,
    });

    const result = await service.preview({
      userId: USER_ID,
      batchId: BATCH_ID,
    });

    expect(result.discountSource).toBe('NONE');
    expect(usageRepository.count).toHaveBeenCalled();
  });

  it('evaluates eligible promotions and returns the winning discount', async () => {
    const promotion = buildPromotion({
      id: PROMOTION_ID_A,
      code: 'SAVE15',
      discountValue: '15.00',
    });

    const { service } = setupPreview({ promotions: [promotion] });

    const result = await service.preview({
      userId: USER_ID,
      batchId: BATCH_ID,
      promoCode: 'save15',
      groupParticipantCount: 3,
    });

    expect(result.discountSource).toBe(DiscountSource.PROMOTION);
    expect(result.promotionId).toBe(PROMOTION_ID_A);
    expect(result.promotionCode).toBe('SAVE15');
    expect(result.discountAmount).toBe('30.00');
    expect(result.finalAmount).toBe('170.00');
  });

  it('calculateForEnrollment loads trusted data through the transaction manager repositories', async () => {
    const course = {
      id: COURSE_ID,
      categoryId: CATEGORY_ID,
      price: '200.00',
      currency: CourseCurrency.USD,
    } as Course;
    const batch = {
      id: BATCH_ID,
      courseId: COURSE_ID,
      price: null,
      currency: 'USD',
      course,
    } as Batch;
    const promotion = buildPromotion({
      id: PROMOTION_ID_A,
      code: 'SAVE15',
      discountValue: '15.00',
    });

    const managerBatchRepository = {
      findOne: vi.fn().mockResolvedValue(batch),
    };
    const managerPromotionRepository = {
      find: vi.fn().mockResolvedValue([promotion]),
    };
    const managerUsageRepository = {
      count: vi.fn().mockResolvedValue(0),
    };
    const managerMembershipRepository = {
      createQueryBuilder: vi.fn(() => createMembershipQueryBuilder([])),
    };
    const manager = {
      getRepository: vi.fn((entity: unknown) => {
        if (entity === Promotion) {
          return managerPromotionRepository;
        }
        if (entity === PromotionUsage) {
          return managerUsageRepository;
        }
        if (entity === Batch) {
          return managerBatchRepository;
        }
        if (entity === StudentMembership) {
          return managerMembershipRepository;
        }
        throw new Error('Unexpected repository requested.');
      }),
    } as unknown as EntityManager;

    const unusedRepository = {
      find: vi.fn(),
      count: vi.fn(),
      findOne: vi.fn(),
      createQueryBuilder: vi.fn(),
    };
    const service = new DiscountCalculationService(
      unusedRepository as unknown as Repository<Promotion>,
      unusedRepository as unknown as Repository<PromotionUsage>,
      unusedRepository as unknown as Repository<Batch>,
      unusedRepository as unknown as Repository<StudentMembership>,
    );

    const result = await service.calculateForEnrollment(manager, {
      userId: USER_ID,
      batchId: BATCH_ID,
      promoCode: 'save15',
    });

    expect(result.discountSource).toBe(DiscountSource.PROMOTION);
    expect(result.discountAmount).toBe('30.00');
    expect(result.finalAmount).toBe('170.00');
    expect(manager.getRepository).toHaveBeenCalledWith(Batch);
    expect(manager.getRepository).toHaveBeenCalledWith(Promotion);
    expect(manager.getRepository).toHaveBeenCalledWith(PromotionUsage);
    expect(manager.getRepository).toHaveBeenCalledWith(StudentMembership);
    expect(unusedRepository.findOne).not.toHaveBeenCalled();
    expect(unusedRepository.find).not.toHaveBeenCalled();
  });
});
