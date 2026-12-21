import { BadRequestException, NotFoundException } from '@nestjs/common';
import type { DataSource } from 'typeorm';

import type { AuditLogsService } from '../../audit-logs/audit-logs.service.js';
import { Promotion } from '../entities/promotion.entity.js';
import { PromotionUsage } from '../entities/promotion-usage.entity.js';
import { PromotionStatus } from '../enums/promotion-status.enum.js';
import { PromotionUsageStatus } from '../enums/promotion-usage-status.enum.js';
import { PromotionUsageReportService } from './promotion-usage-report.service.js';

const PROMOTION_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';

type QueryCall = { method: string; args: unknown[] };

function buildPromotion(overrides: Partial<Promotion> = {}): Promotion {
  return {
    id: PROMOTION_ID,
    name: 'New Year 2027',
    code: 'NEWYEAR50',
    description: null,
    type: 'PERCENTAGE',
    discountType: 'PERCENTAGE',
    discountValue: '50.00',
    currency: 'USD',
    startAt: new Date('2026-12-01T00:00:00.000Z'),
    endAt: new Date('2027-01-31T23:59:59.000Z'),
    minQuantity: null,
    minOrderAmount: null,
    maxDiscountAmount: null,
    usageLimit: 100,
    usageLimitPerUser: 1,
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
  } as Promotion;
}

function createQueryBuilder(
  results: Record<string, (...args: unknown[]) => unknown> = {},
) {
  const calls: QueryCall[] = [];
  const builder: Record<string, unknown> = {};
  const chainableMethods = [
    'select',
    'addSelect',
    'where',
    'andWhere',
    'groupBy',
    'innerJoin',
    'leftJoin',
    'orderBy',
    'addOrderBy',
    'skip',
    'take',
  ];

  for (const method of chainableMethods) {
    builder[method] = vi.fn((...args: unknown[]) => {
      calls.push({ method, args });
      return builder;
    });
  }

  for (const [method, handler] of Object.entries(results)) {
    builder[method] = vi.fn(async (...args: unknown[]) => {
      calls.push({ method, args });
      return handler(...args);
    });
  }

  return { builder, calls };
}

function createService(options: {
  promotionRepository: Record<string, unknown>;
  usageRepository: Record<string, unknown>;
}) {
  const repositories = new Map<unknown, Record<string, unknown>>([
    [Promotion, options.promotionRepository],
    [PromotionUsage, options.usageRepository],
  ]);
  const dataSource = {
    getRepository: vi.fn((entity: unknown) => repositories.get(entity)),
  } as unknown as DataSource;
  const record = vi.fn().mockResolvedValue(undefined);
  const auditLogsService = {
    record,
  } as unknown as AuditLogsService;

  return {
    service: new PromotionUsageReportService(dataSource, auditLogsService),
    auditLogsService: { record },
  };
}

describe('PromotionUsageReportService', () => {
  describe('getPromotionSummary', () => {
    it('returns status counts, consumed capacity and SQL-aggregated discount totals', async () => {
      const countsBuilder = createQueryBuilder({
        getRawMany: () => [
          { status: PromotionUsageStatus.RESERVED, count: '5' },
          { status: PromotionUsageStatus.APPLIED, count: '65' },
          { status: PromotionUsageStatus.RELEASED, count: '10' },
        ],
      });
      const discountBuilder = createQueryBuilder({
        getRawOne: () => ({ totalAmount: '3250.00' }),
      });
      const usageRepository = {
        createQueryBuilder: vi
          .fn()
          .mockReturnValueOnce(countsBuilder.builder)
          .mockReturnValueOnce(discountBuilder.builder),
      };
      const promotionRepository = {
        findOne: vi.fn().mockResolvedValue(buildPromotion()),
      };
      const { service } = createService({
        promotionRepository,
        usageRepository,
      });

      const result = await service.getPromotionSummary(PROMOTION_ID);

      expect(result).toEqual({
        promotion: {
          id: PROMOTION_ID,
          name: 'New Year 2027',
          code: 'NEWYEAR50',
          status: PromotionStatus.ACTIVE,
          usageLimit: 100,
          usageLimitPerUser: 1,
        },
        usage: {
          reserved: 5,
          applied: 65,
          released: 10,
          totalRecords: 80,
          consumed: 70,
          remainingCapacity: 30,
        },
        appliedDiscount: {
          totalAmount: '3250.00',
          currency: 'USD',
        },
      });
      expect(countsBuilder.calls).toContainEqual({
        method: 'where',
        args: ['usage.promotionId = :promotionId', { promotionId: PROMOTION_ID }],
      });
      expect(discountBuilder.calls).toContainEqual({
        method: 'select',
        args: ['COALESCE(SUM(usage.discountAmount), 0)', 'totalAmount'],
      });
      expect(discountBuilder.calls).toContainEqual({
        method: 'andWhere',
        args: [
          'usage.status = :status',
          { status: PromotionUsageStatus.APPLIED },
        ],
      });
    });

    it('returns null remaining capacity for unlimited promotions', async () => {
      const countsBuilder = createQueryBuilder({ getRawMany: () => [] });
      const discountBuilder = createQueryBuilder({
        getRawOne: () => ({ totalAmount: null }),
      });
      const usageRepository = {
        createQueryBuilder: vi
          .fn()
          .mockReturnValueOnce(countsBuilder.builder)
          .mockReturnValueOnce(discountBuilder.builder),
      };
      const promotionRepository = {
        findOne: vi
          .fn()
          .mockResolvedValue(buildPromotion({ usageLimit: null })),
      };
      const { service } = createService({
        promotionRepository,
        usageRepository,
      });

      const result = await service.getPromotionSummary(PROMOTION_ID);

      expect(result.usage.remainingCapacity).toBeNull();
      expect(result.usage.consumed).toBe(0);
      expect(result.appliedDiscount.totalAmount).toBe('0.00');
    });

    it('formats KHR totals as whole currency and preserves decimal precision', async () => {
      const countsBuilder = createQueryBuilder({ getRawMany: () => [] });
      const discountBuilder = createQueryBuilder({
        getRawOne: () => ({ totalAmount: '500000.00' }),
      });
      const usageRepository = {
        createQueryBuilder: vi
          .fn()
          .mockReturnValueOnce(countsBuilder.builder)
          .mockReturnValueOnce(discountBuilder.builder),
      };
      const { service } = createService({
        promotionRepository: {
          findOne: vi
            .fn()
            .mockResolvedValue(buildPromotion({ currency: 'KHR' })),
        },
        usageRepository,
      });

      const result = await service.getPromotionSummary(PROMOTION_ID);

      expect(result.appliedDiscount).toEqual({
        totalAmount: '500000',
        currency: 'KHR',
      });

      const largeCountsBuilder = createQueryBuilder({ getRawMany: () => [] });
      const largeDiscountBuilder = createQueryBuilder({
        getRawOne: () => ({ totalAmount: '9007199254740993.00' }),
      });
      const largeUsageRepository = {
        createQueryBuilder: vi
          .fn()
          .mockReturnValueOnce(largeCountsBuilder.builder)
          .mockReturnValueOnce(largeDiscountBuilder.builder),
      };
      const { service: largeService } = createService({
        promotionRepository: {
          findOne: vi.fn().mockResolvedValue(buildPromotion()),
        },
        usageRepository: largeUsageRepository,
      });

      const largeResult =
        await largeService.getPromotionSummary(PROMOTION_ID);

      expect(largeResult.appliedDiscount.totalAmount).toBe(
        '9007199254740993.00',
      );
    });

    it('throws NotFoundException when the promotion does not exist', async () => {
      const { service } = createService({
        promotionRepository: { findOne: vi.fn().mockResolvedValue(null) },
        usageRepository: {},
      });

      await expect(
        service.getPromotionSummary(PROMOTION_ID),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('getPromotionUsages', () => {
    it('paginates and applies status, user, search and academy-timezone date filters', async () => {
      const { builder, calls } = createQueryBuilder({
        getManyAndCount: () => [[{ id: 'usage-1' }], 25],
      });
      const usageRepository = {
        createQueryBuilder: vi.fn(() => builder),
      };
      const promotionRepository = {
        exists: vi.fn().mockResolvedValue(true),
      };
      const { service } = createService({
        promotionRepository,
        usageRepository,
      });

      const result = await service.getPromotionUsages(PROMOTION_ID, {
        status: PromotionUsageStatus.APPLIED,
        userId: USER_ID,
        fromDate: '2026-12-01',
        toDate: '2026-12-31',
        search: '50%',
        page: 2,
        limit: 10,
      });

      expect(result).toEqual({
        items: [{ id: 'usage-1' }],
        pagination: {
          page: 2,
          limit: 10,
          total: 25,
          totalPages: 3,
        },
      });
      expect(promotionRepository.exists).toHaveBeenCalledWith({
        where: { id: PROMOTION_ID },
      });
      expect(calls).toContainEqual({
        method: 'andWhere',
        args: [
          'usage.status = :status',
          { status: PromotionUsageStatus.APPLIED },
        ],
      });
      expect(calls).toContainEqual({
        method: 'andWhere',
        args: ['usage.userId = :userId', { userId: USER_ID }],
      });
      // Asia/Phnom_Penh is UTC+7: local midnight is 17:00 UTC the day before.
      expect(calls).toContainEqual({
        method: 'andWhere',
        args: [
          'usage.reservedAt >= :fromDate',
          { fromDate: new Date('2026-11-30T17:00:00.000Z') },
        ],
      });
      expect(calls).toContainEqual({
        method: 'andWhere',
        args: [
          'usage.reservedAt < :toDate',
          { toDate: new Date('2026-12-31T17:00:00.000Z') },
        ],
      });
      expect(calls).toContainEqual({
        method: 'andWhere',
        args: [
          expect.stringContaining('ILIKE :search'),
          { search: '%50\\%%' },
        ],
      });
      expect(calls).toContainEqual({ method: 'skip', args: [10] });
      expect(calls).toContainEqual({ method: 'take', args: [10] });
      expect(calls).toContainEqual({
        method: 'orderBy',
        args: ['usage.reservedAt', 'DESC'],
      });
    });

    it('rejects a reversed date range', async () => {
      const usageRepository = {
        createQueryBuilder: vi.fn(),
      };
      const { service } = createService({
        promotionRepository: {
          exists: vi.fn().mockResolvedValue(true),
        },
        usageRepository,
      });

      await expect(
        service.getPromotionUsages(PROMOTION_ID, {
          fromDate: '2026-12-31',
          toDate: '2026-12-01',
          page: 1,
          limit: 20,
        }),
      ).rejects.toThrow(BadRequestException);
      expect(usageRepository.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('throws NotFoundException for an unknown promotion', async () => {
      const usageRepository = {
        createQueryBuilder: vi.fn(),
      };
      const { service } = createService({
        promotionRepository: {
          exists: vi.fn().mockResolvedValue(false),
        },
        usageRepository,
      });

      await expect(
        service.getPromotionUsages(PROMOTION_ID, { page: 1, limit: 20 }),
      ).rejects.toThrow(NotFoundException);
      expect(usageRepository.createQueryBuilder).not.toHaveBeenCalled();
    });
  });

  describe('getUsageOverview', () => {
    it('aggregates all promotions and groups discounts by currency with date filters', async () => {
      const countsBuilder = createQueryBuilder({
        getRawMany: () => [
          { status: PromotionUsageStatus.RESERVED, count: '5' },
          { status: PromotionUsageStatus.APPLIED, count: '65' },
          { status: PromotionUsageStatus.RELEASED, count: '10' },
        ],
      });
      const discountBuilder = createQueryBuilder({
        getRawMany: () => [
          { currency: 'USD', totalAmount: '3250.00' },
          { currency: 'KHR', totalAmount: '500000.00' },
        ],
      });
      const usageRepository = {
        createQueryBuilder: vi
          .fn()
          .mockReturnValueOnce(countsBuilder.builder)
          .mockReturnValueOnce(discountBuilder.builder),
      };
      const { service } = createService({
        promotionRepository: {},
        usageRepository,
      });

      const result = await service.getUsageOverview(
        '2026-12-01',
        '2026-12-31',
      );

      expect(result).toEqual({
        usage: {
          reserved: 5,
          applied: 65,
          released: 10,
          total: 80,
        },
        discountsByCurrency: [
          { currency: 'USD', totalAmount: '3250.00' },
          { currency: 'KHR', totalAmount: '500000' },
        ],
      });
      expect(countsBuilder.calls).toContainEqual({
        method: 'andWhere',
        args: [
          'usage.reservedAt >= :fromDate',
          { fromDate: new Date('2026-11-30T17:00:00.000Z') },
        ],
      });
      expect(countsBuilder.calls).toContainEqual({
        method: 'andWhere',
        args: [
          'usage.reservedAt < :toDate',
          { toDate: new Date('2026-12-31T17:00:00.000Z') },
        ],
      });
      expect(discountBuilder.calls).toContainEqual({
        method: 'innerJoin',
        args: ['usage.promotion', 'promotion'],
      });
      expect(discountBuilder.calls).toContainEqual({
        method: 'groupBy',
        args: ['promotion.currency'],
      });
      expect(discountBuilder.calls).toContainEqual({
        method: 'andWhere',
        args: [
          'usage.appliedAt >= :fromDate',
          { fromDate: new Date('2026-11-30T17:00:00.000Z') },
        ],
      });
      expect(discountBuilder.calls).toContainEqual({
        method: 'andWhere',
        args: [
          'usage.appliedAt < :toDate',
          { toDate: new Date('2026-12-31T17:00:00.000Z') },
        ],
      });
    });

    it('does not add date filters when the range is omitted', async () => {
      const countsBuilder = createQueryBuilder({
        getRawMany: () => [],
      });
      const discountBuilder = createQueryBuilder({
        getRawMany: () => [],
      });
      const usageRepository = {
        createQueryBuilder: vi
          .fn()
          .mockReturnValueOnce(countsBuilder.builder)
          .mockReturnValueOnce(discountBuilder.builder),
      };
      const { service } = createService({
        promotionRepository: {},
        usageRepository,
      });

      const result = await service.getUsageOverview();

      expect(result.usage.total).toBe(0);
      expect(result.discountsByCurrency).toEqual([]);
      expect(
        countsBuilder.calls.some((call) => call.method === 'andWhere'),
      ).toBe(false);
      expect(
        discountBuilder.calls.some(
          (call) =>
            call.method === 'andWhere' &&
            String(call.args[0]).includes('appliedAt'),
        ),
      ).toBe(false);
    });
  });

  describe('getRemainingCapacity', () => {
    it('counts RESERVED and APPLIED usage as consumed', async () => {
      const usageBuilder = createQueryBuilder({
        getCount: () => 5,
      });
      const usageRepository = {
        createQueryBuilder: vi.fn(() => usageBuilder.builder),
      };
      const { service } = createService({
        promotionRepository: {
          findOne: vi
            .fn()
            .mockResolvedValue(buildPromotion({ usageLimit: 10 })),
        },
        usageRepository,
      });

      const result = await service.getRemainingCapacity(PROMOTION_ID);

      expect(result).toEqual({
        promotionId: PROMOTION_ID,
        usageLimit: 10,
        consumed: 5,
        remaining: 5,
        unlimited: false,
      });
      expect(usageBuilder.calls).toContainEqual({
        method: 'andWhere',
        args: [
          'usage.status IN (:...statuses)',
          {
            statuses: [
              PromotionUsageStatus.RESERVED,
              PromotionUsageStatus.APPLIED,
            ],
          },
        ],
      });
    });

    it('reports unlimited promotions without a remaining count', async () => {
      const usageBuilder = createQueryBuilder({ getCount: () => 3 });
      const { service } = createService({
        promotionRepository: {
          findOne: vi
            .fn()
            .mockResolvedValue(buildPromotion({ usageLimit: null })),
        },
        usageRepository: {
          createQueryBuilder: vi.fn(() => usageBuilder.builder),
        },
      });

      const result = await service.getRemainingCapacity(PROMOTION_ID);

      expect(result).toMatchObject({
        usageLimit: null,
        consumed: 3,
        remaining: null,
        unlimited: true,
      });
    });

    it('throws NotFoundException when the promotion does not exist', async () => {
      const { service } = createService({
        promotionRepository: { findOne: vi.fn().mockResolvedValue(null) },
        usageRepository: {},
      });

      await expect(
        service.getRemainingCapacity(PROMOTION_ID),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('exportPromotionUsages', () => {
    it('returns a formula-safe CSV and records an audit log', async () => {
      const usageRepository = {
        find: vi.fn().mockResolvedValue([
          {
            id: 'usage-1',
            userId: '=1+1',
            enrollmentId: 'enrollment-"1"',
            status: PromotionUsageStatus.APPLIED,
            discountAmount: '20.00',
            reservedAt: new Date('2026-12-01T00:00:00.000Z'),
            appliedAt: new Date('2026-12-02T00:00:00.000Z'),
            releasedAt: null,
          },
        ]),
      };
      const promotionRepository = {
        findOne: vi.fn().mockResolvedValue(buildPromotion()),
      };
      const { service, auditLogsService } = createService({
        promotionRepository,
        usageRepository,
      });

      const csv = await service.exportPromotionUsages(
        PROMOTION_ID,
        USER_ID,
        { ipAddress: '127.0.0.1', userAgent: 'vitest' },
      );

      const lines = csv.split('\r\n');

      expect(lines[0]).toBe(
        [
          '"Usage ID"',
          '"User ID"',
          '"Enrollment ID"',
          '"Status"',
          '"Discount Amount"',
          '"Currency"',
          '"Reserved At"',
          '"Applied At"',
          '"Released At"',
        ].join(','),
      );
      expect(lines[1]).toBe(
        [
          '"usage-1"',
          '"\'=1+1"',
          '"enrollment-""1"""',
          '"APPLIED"',
          '"20.00"',
          '"USD"',
          '"2026-12-01T00:00:00.000Z"',
          '"2026-12-02T00:00:00.000Z"',
          '""',
        ].join(','),
      );
      expect(usageRepository.find).toHaveBeenCalledWith({
        where: { promotionId: PROMOTION_ID },
        order: { reservedAt: 'DESC' },
      });
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: USER_ID,
          action: 'PROMOTION_USAGES_EXPORTED',
          entityType: 'PROMOTION',
          entityId: PROMOTION_ID,
          metadata: expect.objectContaining({
            promotionId: PROMOTION_ID,
            exportedAt: expect.any(String),
            rowCount: 1,
          }),
          ipAddress: '127.0.0.1',
          userAgent: 'vitest',
        }),
      );
    });

    it('throws NotFoundException and does not audit a missing promotion', async () => {
      const usageRepository = { find: vi.fn() };
      const { service, auditLogsService } = createService({
        promotionRepository: { findOne: vi.fn().mockResolvedValue(null) },
        usageRepository,
      });

      await expect(
        service.exportPromotionUsages(PROMOTION_ID),
      ).rejects.toThrow(NotFoundException);
      expect(usageRepository.find).not.toHaveBeenCalled();
      expect(auditLogsService.record).not.toHaveBeenCalled();
    });
  });
});
