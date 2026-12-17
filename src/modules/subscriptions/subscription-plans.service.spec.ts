import {
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import type { DataSource, EntityManager } from 'typeorm';

import { SubscriptionPlansService } from './subscription-plans.service.js';
import { SubscriptionPlan } from './entities/subscription-plan.entity.js';
import { SubscriptionPlanFeature } from './entities/subscription-plan-feature.entity.js';
import { BillingInterval } from './enums/billing-interval.enum.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';

const ACTOR_ID = '00000000-0000-4000-8000-000000000099';

function createService(options: { existingCode?: boolean } = {}) {
  const planRepository = {
    findOne: vi.fn(),
    findOneOrFail: vi.fn(),
    create: vi.fn((input: Partial<SubscriptionPlan>) => input),
    save: vi.fn(async (plan: Partial<SubscriptionPlan>) => ({
      id: plan.id ?? 'plan-1',
      ...plan,
    })),
  };
  const featureRepository = {
    create: vi.fn((input: Partial<SubscriptionPlanFeature>) => input),
    save: vi.fn(async (input: unknown) => input),
    delete: vi.fn(),
  };

  const loadedPlan = {
    id: 'plan-1',
    code: 'GOLD',
    name: 'Gold',
    description: null,
    billingInterval: BillingInterval.MONTHLY,
    intervalCount: 1,
    price: '50.00',
    currency: 'USD',
    trialDays: 0,
    isActive: true,
    isPublic: true,
    sortOrder: 0,
    features: [],
    ...(options.existingCode === false ? {} : {}),
  };

  // First call checks code availability, second loads the created plan.
  planRepository.findOne.mockResolvedValue(
    options.existingCode ? { id: 'other-plan', code: 'GOLD' } : null,
  );
  planRepository.findOneOrFail.mockResolvedValue(loadedPlan);

  const manager = {
    getRepository: vi.fn((entity: unknown) => {
      if (entity === SubscriptionPlan) return planRepository;
      if (entity === SubscriptionPlanFeature) return featureRepository;
      throw new Error('Repository not mocked');
    }),
  } as unknown as EntityManager;

  const dataSource = {
    transaction: vi.fn(
      async (work: (entityManager: EntityManager) => Promise<unknown>) =>
        work(manager),
    ),
  } as unknown as DataSource;

  const auditLogsService = {
    record: vi.fn().mockResolvedValue(undefined),
  };

  const service = new SubscriptionPlansService(
    planRepository as never,
    dataSource,
    auditLogsService as unknown as AuditLogsService,
  );

  return { service, planRepository, featureRepository, auditLogsService };
}

const validDto = {
  code: 'gold',
  name: 'Gold',
  billingInterval: BillingInterval.MONTHLY,
  intervalCount: 1,
  price: '50.00',
  currency: 'usd',
  features: [
    { code: 'gym', name: 'Gym access' },
  ],
};

describe('SubscriptionPlansService', () => {
  it('rejects free trials in the initial implementation policy', async () => {
    const { service, planRepository } = createService();

    await expect(
      service.create({ ...validDto, trialDays: 7 }, ACTOR_ID),
    ).rejects.toBeInstanceOf(BadRequestException);

    expect(planRepository.save).not.toHaveBeenCalled();
  });

  it('rejects non-positive prices', async () => {
    const { service } = createService();

    await expect(
      service.create({ ...validDto, price: '0.00' }, ACTOR_ID),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('creates a plan with normalized code/currency, features and audit log', async () => {
    const { service, planRepository, featureRepository, auditLogsService } =
      createService();

    const result = await service.create(validDto, ACTOR_ID, {
      ipAddress: '127.0.0.1',
    });

    expect(planRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        code: 'GOLD',
        currency: 'USD',
        trialDays: 0,
        billingInterval: BillingInterval.MONTHLY,
      }),
    );
    expect(featureRepository.save).toHaveBeenCalledWith([
      expect.objectContaining({
        planId: 'plan-1',
        code: 'GYM',
        name: 'Gym access',
        isEnabled: true,
      }),
    ]);
    expect(auditLogsService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'subscription_plan.created',
        entityId: 'plan-1',
        actorUserId: ACTOR_ID,
        ipAddress: '127.0.0.1',
      }),
      expect.anything(),
    );
    expect(result.code).toBe('GOLD');
  });

  it('rejects duplicate plan codes', async () => {
    const { service, planRepository } = createService({
      existingCode: true,
    });

    await expect(
      service.create(validDto, ACTOR_ID),
    ).rejects.toBeInstanceOf(ConflictException);

    expect(planRepository.save).not.toHaveBeenCalled();
  });
});
