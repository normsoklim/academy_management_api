import { ConflictException, NotFoundException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

import { Promotion } from '../entities/promotion.entity.js';
import { PromotionUsage } from '../entities/promotion-usage.entity.js';
import { PromotionStatus } from '../enums/promotion-status.enum.js';
import { PromotionUsageStatus } from '../enums/promotion-usage-status.enum.js';
import { PromotionUsageService } from './promotion-usage.service.js';

const PROMOTION_ID = '11111111-1111-4111-8111-111111111111';
const USER_ID = '22222222-2222-4222-8222-222222222222';
const OTHER_USER_ID = '33333333-3333-4333-8333-333333333333';
const ENROLLMENT_ID = '44444444-4444-4444-8444-444444444444';

type QueryCall = { method: string; args: unknown[] };

function buildPromotion(overrides: Partial<Promotion> = {}): Promotion {
  return {
    id: PROMOTION_ID,
    status: PromotionStatus.ACTIVE,
    startAt: new Date('2026-01-01T00:00:00Z'),
    endAt: new Date('2026-12-31T23:59:59Z'),
    usageLimit: null,
    usageLimitPerUser: null,
    ...overrides,
  } as Promotion;
}

function createUsageQueryBuilder(
  counts: number[],
): { qb: Record<string, unknown>; calls: QueryCall[] } {
  const calls: QueryCall[] = [];
  const qb: Record<string, unknown> = {
    where: vi.fn((...args: unknown[]) => {
      calls.push({ method: 'where', args });
      return qb;
    }),
    andWhere: vi.fn((...args: unknown[]) => {
      calls.push({ method: 'andWhere', args });
      return qb;
    }),
    getCount: vi.fn(async () => counts.shift() ?? 0),
  };

  return { qb, calls };
}

function setupReserve(options: {
  promotion?: Promotion | null;
  existingUsage?: PromotionUsage | null;
  counts?: number[];
} = {}) {
  const promotion = options.promotion === undefined
    ? buildPromotion()
    : options.promotion;
  const promotionQb = {
    setLock: vi.fn().mockReturnThis(),
    where: vi.fn().mockReturnThis(),
    getOne: vi.fn().mockResolvedValue(promotion),
  };
  const promotionRepository = {
    createQueryBuilder: vi.fn(() => promotionQb),
  };

  const { qb: usageQb, calls: usageCalls } = createUsageQueryBuilder(
    options.counts ?? [0, 0],
  );
  const usageRepository = {
    findOne: vi.fn().mockResolvedValue(options.existingUsage ?? null),
    createQueryBuilder: vi.fn(() => usageQb),
    create: vi.fn((input: Partial<PromotionUsage>) => ({
      id: 'usage-1',
      ...input,
    })),
    save: vi.fn(async (usage: PromotionUsage) => usage),
  };

  const manager = {
    getRepository: vi.fn((entity: unknown) =>
      entity === Promotion ? promotionRepository : usageRepository,
    ),
  } as unknown as EntityManager;

  return {
    manager,
    promotionQb,
    promotionRepository,
    usageQb,
    usageCalls,
    usageRepository,
  };
}

function setupUsageLookup(usage: Partial<PromotionUsage> | null) {
  const usageRepository = {
    findOne: vi.fn().mockResolvedValue(usage),
    save: vi.fn(async (row: PromotionUsage) => row),
  };
  const manager = {
    getRepository: vi.fn(() => usageRepository),
  } as unknown as EntityManager;

  return { manager, usageRepository };
}

describe('PromotionUsageService', () => {
  const auditLogsService = {
    record: vi.fn().mockResolvedValue(undefined),
  };
  const service = new PromotionUsageService(auditLogsService as never);

  describe('reserve', () => {
    it('locks the promotion row and creates a RESERVED usage', async () => {
      const {
        manager,
        promotionQb,
        promotionRepository,
        usageRepository,
        usageCalls,
      } = setupReserve();

      const usage = await service.reserve(manager, {
        promotionId: PROMOTION_ID,
        userId: USER_ID,
        enrollmentId: ENROLLMENT_ID,
        discountAmount: '20.00',
      });

      expect(promotionRepository.createQueryBuilder).toHaveBeenCalledWith(
        'promotion',
      );
      expect(promotionQb.setLock).toHaveBeenCalledWith('pessimistic_write');
      expect(promotionQb.where).toHaveBeenCalledWith(
        'promotion.id = :promotionId',
        { promotionId: PROMOTION_ID },
      );
      expect(usageRepository.create).toHaveBeenCalledWith({
        promotionId: PROMOTION_ID,
        userId: USER_ID,
        enrollmentId: ENROLLMENT_ID,
        status: PromotionUsageStatus.RESERVED,
        discountAmount: '20.00',
        reservedAt: expect.any(Date),
        appliedAt: null,
        releasedAt: null,
      });
      expect(usageRepository.save).toHaveBeenCalledWith(
        expect.objectContaining({ status: PromotionUsageStatus.RESERVED }),
      );
      expect(usage).toMatchObject({
        promotionId: PROMOTION_ID,
        userId: USER_ID,
        enrollmentId: ENROLLMENT_ID,
        status: PromotionUsageStatus.RESERVED,
      });
      expect(usageCalls).toContainEqual({
        method: 'where',
        args: ['usage.promotionId = :promotionId', { promotionId: PROMOTION_ID }],
      });
      expect(usageCalls).toContainEqual({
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

    it('throws NotFoundException when the promotion does not exist', async () => {
      const { manager } = setupReserve({ promotion: null });

      await expect(
        service.reserve(manager, {
          promotionId: PROMOTION_ID,
          userId: USER_ID,
          enrollmentId: ENROLLMENT_ID,
          discountAmount: '20.00',
        }),
      ).rejects.toThrow(NotFoundException);
    });

    it('rejects promotions that are not active or outside their validity window', async () => {
      const cases: Array<[PromotionStatus, Date, Date]> = [
        [PromotionStatus.DISABLED, new Date('2026-01-01T00:00:00Z'), new Date('2026-12-31T23:59:59Z')],
        [PromotionStatus.ACTIVE, new Date('2099-01-01T00:00:00Z'), new Date('2099-12-31T23:59:59Z')],
        [PromotionStatus.ACTIVE, new Date('2020-01-01T00:00:00Z'), new Date('2020-12-31T23:59:59Z')],
      ];

      for (const [status, startAt, endAt] of cases) {
        const { manager, usageRepository } = setupReserve({
          promotion: buildPromotion({ status, startAt, endAt }),
        });

        await expect(
          service.reserve(manager, {
            promotionId: PROMOTION_ID,
            userId: USER_ID,
            enrollmentId: ENROLLMENT_ID,
            discountAmount: '20.00',
          }),
        ).rejects.toThrow(ConflictException);

        expect(usageRepository.save).not.toHaveBeenCalled();
      }
    });

    it('rejects a second reservation for the same enrollment', async () => {
      const { manager, usageRepository } = setupReserve({
        existingUsage: {
          id: 'existing',
          enrollmentId: ENROLLMENT_ID,
        } as PromotionUsage,
      });

      await expect(
        service.reserve(manager, {
          promotionId: PROMOTION_ID,
          userId: USER_ID,
          enrollmentId: ENROLLMENT_ID,
          discountAmount: '20.00',
        }),
      ).rejects.toThrow(ConflictException);
      expect(usageRepository.save).not.toHaveBeenCalled();
    });

    it('translates a concurrent duplicate-enrollment unique violation into ConflictException', async () => {
      const { manager, usageRepository } = setupReserve();
      usageRepository.save.mockRejectedValue(
        Object.assign(new Error('duplicate key'), { code: '23505' }),
      );

      await expect(
        service.reserve(manager, {
          promotionId: PROMOTION_ID,
          userId: USER_ID,
          enrollmentId: ENROLLMENT_ID,
          discountAmount: '20.00',
        }),
      ).rejects.toThrow(ConflictException);
    });

    it('rejects a reservation when the total usage limit is already reached', async () => {
      const { manager, usageRepository } = setupReserve({
        promotion: buildPromotion({ usageLimit: 1 }),
        counts: [1],
      });

      await expect(
        service.reserve(manager, {
          promotionId: PROMOTION_ID,
          userId: USER_ID,
          enrollmentId: ENROLLMENT_ID,
          discountAmount: '20.00',
        }),
      ).rejects.toThrow('Promotion usage limit has been reached.');
      expect(usageRepository.save).not.toHaveBeenCalled();
    });

    it('enforces the per-user usage limit including outstanding reservations', async () => {
      const { manager, usageRepository, usageCalls } = setupReserve({
        promotion: buildPromotion({ usageLimit: 5, usageLimitPerUser: 1 }),
        counts: [0, 1],
      });

      await expect(
        service.reserve(manager, {
          promotionId: PROMOTION_ID,
          userId: USER_ID,
          enrollmentId: ENROLLMENT_ID,
          discountAmount: '20.00',
        }),
      ).rejects.toThrow('You have reached this promotion usage limit.');
      expect(usageRepository.save).not.toHaveBeenCalled();
      expect(usageCalls).toContainEqual({
        method: 'andWhere',
        args: ['usage.userId = :userId', { userId: USER_ID }],
      });
    });
  });

  describe('apply', () => {
    it('moves a RESERVED usage to APPLIED under a row lock and audits it', async () => {
      const usage = {
        id: 'usage-1',
        enrollmentId: ENROLLMENT_ID,
        promotionId: PROMOTION_ID,
        status: PromotionUsageStatus.RESERVED,
        discountAmount: '20.00',
        appliedAt: null,
      } as PromotionUsage;
      const { manager, usageRepository } = setupUsageLookup(usage);

      const result = await service.apply(manager, ENROLLMENT_ID);

      expect(usageRepository.findOne).toHaveBeenCalledWith({
        where: { enrollmentId: ENROLLMENT_ID },
        lock: { mode: 'pessimistic_write' },
      });
      expect(usage.status).toBe(PromotionUsageStatus.APPLIED);
      expect(usage.appliedAt).toBeInstanceOf(Date);
      expect(usageRepository.save).toHaveBeenCalledWith(usage);
      expect(result).toEqual({
        status: PromotionUsageStatus.APPLIED,
        requiresReconciliation: false,
      });
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'PROMOTION_USAGE_APPLIED' }),
        manager,
      );
    });

    it('is idempotent when the usage is already APPLIED', async () => {
      const usage = {
        id: 'usage-1',
        enrollmentId: ENROLLMENT_ID,
        status: PromotionUsageStatus.APPLIED,
        appliedAt: new Date('2026-06-01T00:00:00Z'),
      } as PromotionUsage;
      const { manager, usageRepository } = setupUsageLookup(usage);

      const result = await service.apply(manager, ENROLLMENT_ID);

      expect(usage.appliedAt).toEqual(new Date('2026-06-01T00:00:00Z'));
      expect(usageRepository.save).not.toHaveBeenCalled();
      expect(result).toEqual({
        status: PromotionUsageStatus.APPLIED,
        requiresReconciliation: false,
      });
    });

    it('never revives a RELEASED reservation and flags it for reconciliation', async () => {
      const usage = {
        id: 'usage-1',
        enrollmentId: ENROLLMENT_ID,
        status: PromotionUsageStatus.RELEASED,
        appliedAt: null,
      } as PromotionUsage;
      const released = setupUsageLookup(usage);
      const result = await service.apply(released.manager, ENROLLMENT_ID);
      expect(usage.status).toBe(PromotionUsageStatus.RELEASED);
      expect(released.usageRepository.save).not.toHaveBeenCalled();
      expect(result).toEqual({
        status: PromotionUsageStatus.RELEASED,
        requiresReconciliation: true,
      });

      const missing = setupUsageLookup(null);
      const missingResult = await service.apply(missing.manager, ENROLLMENT_ID);
      expect(missingResult).toEqual({
        status: null,
        requiresReconciliation: false,
      });
      expect(missing.usageRepository.save).not.toHaveBeenCalled();
    });
  });

  describe('release', () => {
    it('moves a RESERVED usage to RELEASED under a row lock', async () => {
      const usage = {
        id: 'usage-1',
        enrollmentId: ENROLLMENT_ID,
        status: PromotionUsageStatus.RESERVED,
        releasedAt: null,
      } as PromotionUsage;
      const { manager, usageRepository } = setupUsageLookup(usage);

      await service.release(manager, ENROLLMENT_ID);

      expect(usageRepository.findOne).toHaveBeenCalledWith({
        where: { enrollmentId: ENROLLMENT_ID },
        lock: { mode: 'pessimistic_write' },
      });
      expect(usage.status).toBe(PromotionUsageStatus.RELEASED);
      expect(usage.releasedAt).toBeInstanceOf(Date);
      expect(usageRepository.save).toHaveBeenCalledWith(usage);
    });

    it('is idempotent when the reservation is already RELEASED', async () => {
      const usage = {
        id: 'usage-1',
        enrollmentId: ENROLLMENT_ID,
        status: PromotionUsageStatus.RELEASED,
      } as PromotionUsage;
      const { manager, usageRepository } = setupUsageLookup(usage);

      await service.release(manager, ENROLLMENT_ID);

      expect(usageRepository.save).not.toHaveBeenCalled();
    });

    it('does not release an APPLIED usage (e.g. a confirmed/paid enrollment)', async () => {
      const usage = {
        id: 'usage-1',
        enrollmentId: ENROLLMENT_ID,
        status: PromotionUsageStatus.APPLIED,
        releasedAt: null,
      } as PromotionUsage;
      const { manager, usageRepository } = setupUsageLookup(usage);

      await service.release(manager, ENROLLMENT_ID);

      expect(usage.status).toBe(PromotionUsageStatus.APPLIED);
      expect(usage.releasedAt).toBeNull();
      expect(usageRepository.save).not.toHaveBeenCalled();
    });
  });

  it('serializes concurrent reservations so only one consumes the last remaining use', async () => {
    const promotion = buildPromotion({ usageLimit: 1 });
    const usages: PromotionUsage[] = [];
    let lockHeld = false;
    const lockWaiters: Array<() => void> = [];

    const acquireLock = async () => {
      if (lockHeld) {
        await new Promise<void>((resolve) => lockWaiters.push(resolve));
        return;
      }

      lockHeld = true;
    };

    const releaseLock = () => {
      const next = lockWaiters.shift();

      if (next) {
        next();
        return;
      }

      lockHeld = false;
    };

    const promotionRepository = {
      createQueryBuilder: () => {
        const qb = {
          setLock: () => qb,
          where: () => qb,
          getOne: async () => {
            await acquireLock();
            return promotion;
          },
        };
        return qb;
      },
    };

    const usageRepository = {
      findOne: async ({
        where,
      }: {
        where: { enrollmentId?: string };
      }) =>
        usages.find((row) => row.enrollmentId === where.enrollmentId) ?? null,
      create: (input: Partial<PromotionUsage>) =>
        ({ id: `usage-${usages.length + 1}`, ...input }) as PromotionUsage,
      save: async (usage: PromotionUsage) => {
        usages.push(usage);
        // A real transaction releases its row lock at commit, after the row
        // becomes visible to the next reserving transaction.
        releaseLock();
        return usage;
      },
      createQueryBuilder: () => {
        let promotionId: string | undefined;
        let userId: string | undefined;
        let statuses: PromotionUsageStatus[] = [];
        const qb = {
          where: (_sql: string, params: { promotionId?: string }) => {
            promotionId = params.promotionId;
            return qb;
          },
          andWhere: (
            _sql: string,
            params: { statuses?: PromotionUsageStatus[]; userId?: string },
          ) => {
            if (params.statuses) {
              statuses = params.statuses;
            }
            if (params.userId) {
              userId = params.userId;
            }
            return qb;
          },
          getCount: async () =>
            usages.filter(
              (row) =>
                row.promotionId === promotionId &&
                statuses.includes(row.status) &&
                (userId === undefined || row.userId === userId),
            ).length,
        };
        return qb;
      },
    };

    const manager = {
      getRepository: (entity: unknown) =>
        entity === Promotion ? promotionRepository : usageRepository,
    } as unknown as EntityManager;

    const results = await Promise.allSettled([
      service.reserve(manager, {
        promotionId: PROMOTION_ID,
        userId: USER_ID,
        enrollmentId: ENROLLMENT_ID,
        discountAmount: '20.00',
      }),
      service.reserve(manager, {
        promotionId: PROMOTION_ID,
        userId: OTHER_USER_ID,
        enrollmentId: '55555555-5555-4555-8555-555555555555',
        discountAmount: '20.00',
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter(
      (r): r is PromiseRejectedResult => r.status === 'rejected',
    );

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(ConflictException);
    expect(usages).toHaveLength(1);
    expect(usages[0].status).toBe(PromotionUsageStatus.RESERVED);
  });
});
