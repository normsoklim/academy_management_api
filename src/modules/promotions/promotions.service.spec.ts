import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { PromotionsService } from './promotions.service.js';
import { Promotion } from './entities/promotion.entity.js';
import { PromotionGroupTier } from './entities/promotion-group-tier.entity.js';
import { PromotionUsage } from './entities/promotion-usage.entity.js';
import { PromotionCourse } from './entities/promotion-course.entity.js';
import { PromotionCategory } from './entities/promotion-category.entity.js';
import { PromotionBatch } from './entities/promotion-batch.entity.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { PromotionType } from './enums/promotion-type.enum.js';
import { PromotionStatus } from './enums/promotion-status.enum.js';
import { DiscountType } from './enums/discount-type.enum.js';

const PROMOTION_ID = '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e5f801';
const COURSE_ID = '2a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c02';
const CATEGORY_ID = '3b9c8d7e-6f5a-4b4c-9d3e-2f1a0b9c8d03';
const BATCH_ID = '4c0d9e8f-7a6b-4c5d-8e4f-3a2b1c0d9e04';
const ACTOR_ID = '00000000-0000-4000-8000-000000000099';

function buildPromotion(overrides: Partial<Promotion> = {}): Promotion {
  return {
    id: PROMOTION_ID,
    name: 'Early Bird 20%',
    code: 'EARLY20',
    description: null,
    type: PromotionType.EARLY_BIRD,
    discountType: DiscountType.PERCENTAGE,
    discountValue: '20.00',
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
    status: PromotionStatus.DRAFT,
    createdBy: ACTOR_ID,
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

function createCodeQueryBuilder(existing: Promotion | null = null) {
  return {
    withDeleted: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    getOne: vi.fn().mockResolvedValue(existing),
  };
}

function createListQueryBuilder(
  data: Promotion[] = [buildPromotion()],
  total = 1,
) {
  return {
    orderBy: vi.fn().mockReturnThis(),
    andWhere: vi.fn().mockReturnThis(),
    skip: vi.fn().mockReturnThis(),
    take: vi.fn().mockReturnThis(),
    getManyAndCount: vi.fn().mockResolvedValue([data, total]),
  };
}

describe('PromotionsService', () => {
  let service: PromotionsService;

  let promotionRepository: {
    findOne: ReturnType<typeof vi.fn>;
    createQueryBuilder: ReturnType<typeof vi.fn>;
  };
  let txPromotionRepository: {
    findOne: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
    createQueryBuilder: ReturnType<typeof vi.fn>;
  };
  let txGroupTierRepository: {
    find: ReturnType<typeof vi.fn>;
    delete: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };
  let txUsageRepository: { count: ReturnType<typeof vi.fn> };
  let txCourseRepository: {
    delete: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };
  let txCategoryRepository: {
    delete: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };
  let txBatchRepository: {
    delete: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };
  let manager: { getRepository: ReturnType<typeof vi.fn> };
  let auditLogsService: { record: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    promotionRepository = {
      findOne: vi.fn(),
      createQueryBuilder: vi.fn(),
    };
    txPromotionRepository = {
      findOne: vi.fn(),
      create: vi.fn((input: Partial<Promotion>) => input as Promotion),
      save: vi.fn(async (promotion: Promotion) => ({
        ...promotion,
        id: promotion.id ?? PROMOTION_ID,
      })),
      createQueryBuilder: vi.fn(() => createCodeQueryBuilder()),
    };
    txGroupTierRepository = {
      find: vi.fn().mockResolvedValue([]),
      delete: vi.fn().mockResolvedValue(undefined),
      create: vi.fn((input: Partial<PromotionGroupTier>) =>
        input as PromotionGroupTier,
      ),
      save: vi.fn(async (rows: PromotionGroupTier[]) => rows),
    };
    txUsageRepository = { count: vi.fn().mockResolvedValue(0) };
    txCourseRepository = {
      delete: vi.fn().mockResolvedValue(undefined),
      create: vi.fn((input: Partial<PromotionCourse>) =>
        input as PromotionCourse,
      ),
      save: vi.fn(async (rows: PromotionCourse[]) => rows),
    };
    txCategoryRepository = {
      delete: vi.fn().mockResolvedValue(undefined),
      create: vi.fn((input: Partial<PromotionCategory>) =>
        input as PromotionCategory,
      ),
      save: vi.fn(async (rows: PromotionCategory[]) => rows),
    };
    txBatchRepository = {
      delete: vi.fn().mockResolvedValue(undefined),
      create: vi.fn((input: Partial<PromotionBatch>) =>
        input as PromotionBatch,
      ),
      save: vi.fn(async (rows: PromotionBatch[]) => rows),
    };

    manager = {
      getRepository: vi.fn((entity: unknown) => {
        switch (entity) {
          case Promotion:
            return txPromotionRepository;
          case PromotionGroupTier:
            return txGroupTierRepository;
          case PromotionUsage:
            return txUsageRepository;
          case PromotionCourse:
            return txCourseRepository;
          case PromotionCategory:
            return txCategoryRepository;
          case PromotionBatch:
            return txBatchRepository;
          default:
            throw new Error('Unexpected repository requested in test.');
        }
      }),
    };

    const dataSource = {
      transaction: vi.fn(
        async (work: (entityManager: unknown) => Promise<unknown>) =>
          work(manager),
      ),
    };

    auditLogsService = {
      record: vi.fn().mockResolvedValue(undefined),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PromotionsService,
        {
          provide: getRepositoryToken(Promotion),
          useValue: promotionRepository,
        },
        { provide: DataSource, useValue: dataSource },
        { provide: AuditLogsService, useValue: auditLogsService },
      ],
    }).compile();

    service = module.get<PromotionsService>(PromotionsService);
  });

  describe('create', () => {
    const baseDto = {
      name: 'Early Bird 20%',
      code: ' early20 ',
      type: PromotionType.EARLY_BIRD,
      discountType: DiscountType.PERCENTAGE,
      discountValue: 20,
      startAt: '2026-12-01T00:00:00.000Z',
      endAt: '2027-01-31T23:59:59.000Z',
    };

    it('creates a percentage promotion as draft, normalizes the code, and records an audit event', async () => {
      txPromotionRepository.findOne.mockResolvedValue(
        buildPromotion({
          code: 'EARLY20',
          courses: [
            {
              id: 'pc-1',
              promotionId: PROMOTION_ID,
              courseId: COURSE_ID,
              createdAt: new Date('2026-12-01T00:00:00.000Z'),
              promotion: undefined as unknown as Promotion,
              course: undefined as never,
            },
          ],
        }),
      );

      const result = await service.create(
        {
          ...baseDto,
          eligibility: { courseIds: [COURSE_ID] },
        },
        ACTOR_ID,
        { ipAddress: '127.0.0.1', requestId: 'request-1' },
      );

      expect(txPromotionRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Early Bird 20%',
          code: 'EARLY20',
          type: PromotionType.EARLY_BIRD,
          discountType: DiscountType.PERCENTAGE,
          discountValue: '20.00',
          status: PromotionStatus.DRAFT,
          createdBy: ACTOR_ID,
        }),
      );
      expect(txCourseRepository.save).toHaveBeenCalledWith([
        expect.objectContaining({
          promotionId: PROMOTION_ID,
          courseId: COURSE_ID,
        }),
      ]);
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: ACTOR_ID,
          action: 'PROMOTION_CREATED',
          entityType: 'PROMOTION',
          entityId: PROMOTION_ID,
          description: 'Promotion created.',
          ipAddress: '127.0.0.1',
          requestId: 'request-1',
        }),
        manager,
      );
      expect(result.eligibility.courseIds).toEqual([COURSE_ID]);
    });

    it('creates a group promotion with tiers and eligibility targeting', async () => {
      txPromotionRepository.findOne.mockResolvedValue(
        buildPromotion({
          type: PromotionType.GROUP,
          discountType: DiscountType.NONE,
          discountValue: null,
        }),
      );

      await service.create(
        {
          name: 'Group Discount',
          type: PromotionType.GROUP,
          startAt: '2026-12-01T00:00:00.000Z',
          endAt: '2027-01-31T23:59:59.000Z',
          groupTiers: [
            {
              minParticipants: 3,
              maxParticipants: 5,
              discountType: DiscountType.PERCENTAGE,
              discountValue: 5,
            },
            {
              minParticipants: 6,
              maxParticipants: 10,
              discountType: DiscountType.PERCENTAGE,
              discountValue: 10,
            },
            {
              minParticipants: 11,
              discountType: DiscountType.PERCENTAGE,
              discountValue: 15,
            },
          ],
          eligibility: {
            categoryIds: [CATEGORY_ID],
            batchIds: [BATCH_ID],
          },
        },
        ACTOR_ID,
      );

      expect(txPromotionRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          type: PromotionType.GROUP,
          discountType: DiscountType.NONE,
          discountValue: null,
          buyQuantity: null,
          freeQuantity: null,
        }),
      );
      expect(txGroupTierRepository.save).toHaveBeenCalledWith([
        expect.objectContaining({
          promotionId: PROMOTION_ID,
          minParticipants: 3,
          maxParticipants: 5,
          discountValue: '5.00',
        }),
        expect.objectContaining({
          promotionId: PROMOTION_ID,
          minParticipants: 6,
          maxParticipants: 10,
          discountValue: '10.00',
        }),
        expect.objectContaining({
          promotionId: PROMOTION_ID,
          minParticipants: 11,
          maxParticipants: null,
          discountValue: '15.00',
        }),
      ]);
      expect(txCategoryRepository.save).toHaveBeenCalledWith([
        expect.objectContaining({
          promotionId: PROMOTION_ID,
          categoryId: CATEGORY_ID,
        }),
      ]);
      expect(txBatchRepository.save).toHaveBeenCalledWith([
        expect.objectContaining({
          promotionId: PROMOTION_ID,
          batchId: BATCH_ID,
        }),
      ]);
    });

    it('creates a BOGO promotion with buy and free quantities', async () => {
      txPromotionRepository.findOne.mockResolvedValue(
        buildPromotion({
          type: PromotionType.BOGO,
          discountType: DiscountType.BOGO,
          discountValue: null,
          buyQuantity: 1,
          freeQuantity: 1,
        }),
      );

      await service.create(
        {
          name: 'Buy 1 Get 1',
          type: PromotionType.BOGO,
          buyQuantity: 1,
          freeQuantity: 1,
          startAt: '2026-12-01T00:00:00.000Z',
          endAt: '2027-01-31T23:59:59.000Z',
        },
        ACTOR_ID,
      );

      expect(txPromotionRepository.create).toHaveBeenCalledWith(
        expect.objectContaining({
          type: PromotionType.BOGO,
          discountType: DiscountType.BOGO,
          discountValue: null,
          buyQuantity: 1,
          freeQuantity: 1,
        }),
      );
    });

    it('rejects a percentage discount greater than 100', async () => {
      await expect(
        service.create(
          {
            ...baseDto,
            type: PromotionType.PERCENTAGE,
            discountType: DiscountType.PERCENTAGE,
            discountValue: 150,
          },
          ACTOR_ID,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(txPromotionRepository.save).not.toHaveBeenCalled();
    });

    it('rejects overlapping group tiers', async () => {
      await expect(
        service.create(
          {
            name: 'Overlapping Group',
            type: PromotionType.GROUP,
            startAt: '2026-12-01T00:00:00.000Z',
            endAt: '2027-01-31T23:59:59.000Z',
            groupTiers: [
              {
                minParticipants: 3,
                maxParticipants: 5,
                discountType: DiscountType.PERCENTAGE,
                discountValue: 5,
              },
              {
                minParticipants: 5,
                maxParticipants: 10,
                discountType: DiscountType.PERCENTAGE,
                discountValue: 10,
              },
            ],
          },
          ACTOR_ID,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(txPromotionRepository.save).not.toHaveBeenCalled();
    });

    it('rejects a BOGO promotion without buy and free quantities', async () => {
      await expect(
        service.create(
          {
            name: 'Incomplete BOGO',
            type: PromotionType.BOGO,
            startAt: '2026-12-01T00:00:00.000Z',
            endAt: '2027-01-31T23:59:59.000Z',
          },
          ACTOR_ID,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(txPromotionRepository.save).not.toHaveBeenCalled();
    });

    it('rejects a duplicate promotion code', async () => {
      txPromotionRepository.createQueryBuilder.mockReturnValue(
        createCodeQueryBuilder(buildPromotion({ code: 'EARLY20' })),
      );

      await expect(service.create(baseDto, ACTOR_ID)).rejects.toBeInstanceOf(
        ConflictException,
      );
      expect(txPromotionRepository.save).not.toHaveBeenCalled();
    });

    it('maps a PostgreSQL unique violation to a conflict', async () => {
      txPromotionRepository.save.mockRejectedValue({ code: '23505' });

      await expect(service.create(baseDto, ACTOR_ID)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });
  });

  describe('findAll', () => {
    it('applies search, filters, and pagination', async () => {
      const qb = createListQueryBuilder();
      promotionRepository.createQueryBuilder.mockReturnValue(qb);

      await expect(
        service.findAll({
          page: 2,
          limit: 5,
          search: '  early ',
          type: PromotionType.EARLY_BIRD,
          status: PromotionStatus.ACTIVE,
          code: 'EARLY20',
        }),
      ).resolves.toEqual({
        data: [buildPromotion()],
        pagination: { page: 2, limit: 5, total: 1, totalPages: 1 },
      });

      expect(qb.andWhere).toHaveBeenCalledWith(
        expect.stringContaining('promotion.name ILIKE :search'),
        { search: '%early%' },
      );
      expect(qb.andWhere).toHaveBeenCalledWith('promotion.type = :type', {
        type: PromotionType.EARLY_BIRD,
      });
      expect(qb.andWhere).toHaveBeenCalledWith('promotion.status = :status', {
        status: PromotionStatus.ACTIVE,
      });
      expect(qb.andWhere).toHaveBeenCalledWith('promotion.code = :code', {
        code: 'EARLY20',
      });
      expect(qb.skip).toHaveBeenCalledWith(5);
      expect(qb.take).toHaveBeenCalledWith(5);
    });

    it('uses default pagination when no query values are provided', async () => {
      const qb = createListQueryBuilder();
      promotionRepository.createQueryBuilder.mockReturnValue(qb);

      await service.findAll({ page: 1, limit: 20 });

      expect(qb.skip).toHaveBeenCalledWith(0);
      expect(qb.take).toHaveBeenCalledWith(20);
    });
  });

  describe('findOne', () => {
    it('returns a promotion with sorted group tiers and eligibility', async () => {
      promotionRepository.findOne.mockResolvedValue(
        buildPromotion({
          groupTiers: [
            {
              id: 'tier-2',
              promotionId: PROMOTION_ID,
              minParticipants: 6,
              maxParticipants: 10,
              discountType: DiscountType.PERCENTAGE,
              discountValue: '10.00',
              createdAt: new Date('2026-12-01T00:00:00.000Z'),
              promotion: undefined as unknown as Promotion,
            },
            {
              id: 'tier-1',
              promotionId: PROMOTION_ID,
              minParticipants: 3,
              maxParticipants: 5,
              discountType: DiscountType.PERCENTAGE,
              discountValue: '5.00',
              createdAt: new Date('2026-12-01T00:00:00.000Z'),
              promotion: undefined as unknown as Promotion,
            },
          ],
          courses: [
            {
              id: 'pc-1',
              promotionId: PROMOTION_ID,
              courseId: COURSE_ID,
              createdAt: new Date('2026-12-01T00:00:00.000Z'),
              promotion: undefined as unknown as Promotion,
              course: undefined as never,
            },
          ],
          categories: [
            {
              id: 'pcat-1',
              promotionId: PROMOTION_ID,
              categoryId: CATEGORY_ID,
              createdAt: new Date('2026-12-01T00:00:00.000Z'),
              promotion: undefined as unknown as Promotion,
              category: undefined as never,
            },
          ],
          batches: [
            {
              id: 'pb-1',
              promotionId: PROMOTION_ID,
              batchId: BATCH_ID,
              createdAt: new Date('2026-12-01T00:00:00.000Z'),
              promotion: undefined as unknown as Promotion,
              batch: undefined as never,
            },
          ],
        }),
      );

      const result = await service.findOne(PROMOTION_ID);

      expect(result.groupTiers.map((tier) => tier.minParticipants)).toEqual([
        3, 6,
      ]);
      expect(result.eligibility).toEqual({
        courseIds: [COURSE_ID],
        categoryIds: [CATEGORY_ID],
        batchIds: [BATCH_ID],
      });
    });

    it('throws NotFoundException when the promotion does not exist', async () => {
      promotionRepository.findOne.mockResolvedValue(null);

      await expect(service.findOne(PROMOTION_ID)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    it('updates provided fields and records before-and-after audit values', async () => {
      const locked = buildPromotion();
      const loaded = buildPromotion({
        name: 'Updated Early Bird',
        discountValue: '25.00',
        updatedBy: ACTOR_ID,
      });
      txPromotionRepository.findOne.mockImplementation(
        async (options?: { lock?: unknown }) =>
          options?.lock ? locked : loaded,
      );

      const result = await service.update(
        PROMOTION_ID,
        { name: 'Updated Early Bird', discountValue: 25 },
        ACTOR_ID,
        { requestId: 'request-2' },
      );

      expect(result.name).toBe('Updated Early Bird');
      expect(result.discountValue).toBe('25.00');
      expect(txPromotionRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'Updated Early Bird',
          discountValue: '25.00',
          updatedBy: ACTOR_ID,
        }),
      );
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: ACTOR_ID,
          action: 'PROMOTION_UPDATED',
          entityType: 'PROMOTION',
          entityId: PROMOTION_ID,
          description: 'Promotion updated.',
          oldValues: expect.objectContaining({ discountValue: '20.00' }),
          newValues: expect.objectContaining({ discountValue: '25.00' }),
          requestId: 'request-2',
        }),
        manager,
      );
    });

    it('rejects updating a disabled promotion', async () => {
      txPromotionRepository.findOne.mockResolvedValue(
        buildPromotion({ status: PromotionStatus.DISABLED }),
      );

      await expect(
        service.update(PROMOTION_ID, { name: 'Nope' }, ACTOR_ID),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(txPromotionRepository.save).not.toHaveBeenCalled();
    });

    it('rejects updating a promotion that has been used', async () => {
      txPromotionRepository.findOne.mockResolvedValue(buildPromotion());
      txUsageRepository.count.mockResolvedValue(1);

      await expect(
        service.update(PROMOTION_ID, { name: 'Nope' }, ACTOR_ID),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(txPromotionRepository.save).not.toHaveBeenCalled();
    });

    it('rejects an update that makes endAt earlier than startAt', async () => {
      txPromotionRepository.findOne.mockResolvedValue(buildPromotion());

      await expect(
        service.update(
          PROMOTION_ID,
          { endAt: '2026-11-01T00:00:00.000Z' },
          ACTOR_ID,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(txPromotionRepository.save).not.toHaveBeenCalled();
    });

    it('keeps existing group tiers when updating a group promotion without resending them', async () => {
      const locked = buildPromotion({
        type: PromotionType.GROUP,
        discountType: DiscountType.NONE,
        discountValue: null,
      });
      txPromotionRepository.findOne.mockImplementation(
        async (options?: { lock?: unknown }) =>
          options?.lock ? locked : locked,
      );
      txGroupTierRepository.find.mockResolvedValue([
        {
          id: 'tier-1',
          promotionId: PROMOTION_ID,
          minParticipants: 3,
          maxParticipants: 5,
          discountType: DiscountType.PERCENTAGE,
          discountValue: '5.00',
          createdAt: new Date('2026-12-01T00:00:00.000Z'),
          promotion: undefined as unknown as Promotion,
        },
      ]);

      await service.update(PROMOTION_ID, { name: 'Group Renamed' }, ACTOR_ID);

      expect(txGroupTierRepository.find).toHaveBeenCalledWith({
        where: { promotionId: PROMOTION_ID },
      });
      expect(txGroupTierRepository.delete).not.toHaveBeenCalled();
      expect(txPromotionRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Group Renamed' }),
      );
    });

    it('replaces group tiers when they are provided', async () => {
      const locked = buildPromotion({
        type: PromotionType.GROUP,
        discountType: DiscountType.NONE,
        discountValue: null,
      });
      txPromotionRepository.findOne.mockImplementation(
        async (options?: { lock?: unknown }) =>
          options?.lock ? locked : locked,
      );

      await service.update(
        PROMOTION_ID,
        {
          groupTiers: [
            {
              minParticipants: 3,
              maxParticipants: 5,
              discountType: DiscountType.PERCENTAGE,
              discountValue: 5,
            },
          ],
        },
        ACTOR_ID,
      );

      expect(txGroupTierRepository.delete).toHaveBeenCalledWith({
        promotionId: PROMOTION_ID,
      });
      expect(txGroupTierRepository.save).toHaveBeenCalledWith([
        expect.objectContaining({
          promotionId: PROMOTION_ID,
          minParticipants: 3,
          maxParticipants: 5,
          discountValue: '5.00',
        }),
      ]);
    });

    it('requires a compatible discountType when changing promotion type', async () => {
      txPromotionRepository.findOne.mockResolvedValue(
        buildPromotion({
          type: PromotionType.GROUP,
          discountType: DiscountType.NONE,
          discountValue: null,
        }),
      );

      await expect(
        service.update(
          PROMOTION_ID,
          { type: PromotionType.PERCENTAGE, discountValue: 10 },
          ACTOR_ID,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(txPromotionRepository.save).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when the promotion does not exist', async () => {
      txPromotionRepository.findOne.mockResolvedValue(null);

      await expect(
        service.update(PROMOTION_ID, { name: 'Nope' }, ACTOR_ID),
      ).rejects.toBeInstanceOf(NotFoundException);
    });

    it('maps a PostgreSQL unique violation to a conflict', async () => {
      txPromotionRepository.findOne.mockResolvedValue(buildPromotion());
      txPromotionRepository.save.mockRejectedValue({ code: '23505' });

      await expect(
        service.update(PROMOTION_ID, { code: 'TAKEN' }, ACTOR_ID),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('activate', () => {
    it('schedules a promotion whose start date is in the future', async () => {
      const futureStart = new Date(Date.now() + 2 * 86400000);
      const futureEnd = new Date(Date.now() + 10 * 86400000);
      const locked = buildPromotion({
        status: PromotionStatus.DRAFT,
        startAt: futureStart,
        endAt: futureEnd,
      });
      txPromotionRepository.findOne.mockImplementation(
        async (options?: { lock?: unknown }) =>
          options?.lock
            ? locked
            : buildPromotion({
                status: PromotionStatus.SCHEDULED,
                startAt: futureStart,
                endAt: futureEnd,
              }),
      );

      await service.activate(PROMOTION_ID, ACTOR_ID, {
        requestId: 'request-3',
      });

      expect(txPromotionRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          status: PromotionStatus.SCHEDULED,
          updatedBy: ACTOR_ID,
        }),
      );
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'PROMOTION_ACTIVATED',
          entityType: 'PROMOTION',
          entityId: PROMOTION_ID,
          requestId: 'request-3',
        }),
        manager,
      );
    });

    it('activates a promotion whose validity period includes now', async () => {
      const pastStart = new Date(Date.now() - 86400000);
      const futureEnd = new Date(Date.now() + 86400000);
      const locked = buildPromotion({
        status: PromotionStatus.DRAFT,
        startAt: pastStart,
        endAt: futureEnd,
      });
      txPromotionRepository.findOne.mockImplementation(
        async (options?: { lock?: unknown }) =>
          options?.lock
            ? locked
            : buildPromotion({
                status: PromotionStatus.ACTIVE,
                startAt: pastStart,
                endAt: futureEnd,
              }),
      );

      await service.activate(PROMOTION_ID, ACTOR_ID);

      expect(txPromotionRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: PromotionStatus.ACTIVE }),
      );
    });

    it('rejects activating an expired promotion', async () => {
      const pastStart = new Date(Date.now() - 10 * 86400000);
      const pastEnd = new Date(Date.now() - 86400000);
      txPromotionRepository.findOne.mockResolvedValue(
        buildPromotion({
          status: PromotionStatus.DRAFT,
          startAt: pastStart,
          endAt: pastEnd,
        }),
      );

      await expect(
        service.activate(PROMOTION_ID, ACTOR_ID),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(txPromotionRepository.save).not.toHaveBeenCalled();
    });

    it('rejects activating a disabled promotion', async () => {
      txPromotionRepository.findOne.mockResolvedValue(
        buildPromotion({ status: PromotionStatus.DISABLED }),
      );

      await expect(
        service.activate(PROMOTION_ID, ACTOR_ID),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects activating an already active promotion', async () => {
      txPromotionRepository.findOne.mockResolvedValue(
        buildPromotion({ status: PromotionStatus.ACTIVE }),
      );

      await expect(
        service.activate(PROMOTION_ID, ACTOR_ID),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('throws NotFoundException when the promotion does not exist', async () => {
      txPromotionRepository.findOne.mockResolvedValue(null);

      await expect(
        service.activate(PROMOTION_ID, ACTOR_ID),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('disable', () => {
    it('disables a promotion and records an audit event', async () => {
      const locked = buildPromotion({ status: PromotionStatus.ACTIVE });
      txPromotionRepository.findOne.mockImplementation(
        async (options?: { lock?: unknown }) =>
          options?.lock
            ? locked
            : buildPromotion({ status: PromotionStatus.DISABLED }),
      );

      await service.disable(PROMOTION_ID, ACTOR_ID, { requestId: 'request-4' });

      expect(txPromotionRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({
          status: PromotionStatus.DISABLED,
          updatedBy: ACTOR_ID,
        }),
      );
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'PROMOTION_DISABLED',
          entityType: 'PROMOTION',
          entityId: PROMOTION_ID,
          oldValues: expect.objectContaining({
            status: PromotionStatus.ACTIVE,
          }),
          newValues: expect.objectContaining({
            status: PromotionStatus.DISABLED,
          }),
          requestId: 'request-4',
        }),
        manager,
      );
    });

    it('rejects disabling an already disabled promotion', async () => {
      txPromotionRepository.findOne.mockResolvedValue(
        buildPromotion({ status: PromotionStatus.DISABLED }),
      );

      await expect(
        service.disable(PROMOTION_ID, ACTOR_ID),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(txPromotionRepository.save).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when the promotion does not exist', async () => {
      txPromotionRepository.findOne.mockResolvedValue(null);

      await expect(
        service.disable(PROMOTION_ID, ACTOR_ID),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
