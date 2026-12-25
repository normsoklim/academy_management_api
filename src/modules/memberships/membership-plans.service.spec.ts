import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';

import { MembershipPlansService } from './membership-plans.service.js';
import { MembershipPlan } from './entities/membership-plan.entity.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { MembershipDuration } from './enums/membership-duration.enum.js';
import type { CreateMembershipPlanDto } from './dto/create-membership-plan.dto.js';
import type { UpdateMembershipPlanDto } from './dto/update-membership-plan.dto.js';

const PLAN_ID = '1f1c2b4a-5d6e-4f70-8a91-b2c3d4e5f601';
const ACTOR_ID = '00000000-0000-4000-8000-000000000099';

function buildPlan(overrides: Partial<MembershipPlan> = {}): MembershipPlan {
  return {
    id: PLAN_ID,
    code: 'STD-MONTHLY',
    name: 'Standard Monthly',
    description: null,
    durationType: MembershipDuration.MONTHLY,
    durationDays: null,
    price: '49.00',
    currency: 'USD',
    isActive: true,
    isPublic: true,
    sortOrder: 0,
    createdAt: new Date('2026-12-16T00:00:00.000Z'),
    updatedAt: new Date('2026-12-16T00:00:00.000Z'),
    deletedAt: null,
    ...overrides,
  } as MembershipPlan;
}

describe('MembershipPlansService', () => {
  let service: MembershipPlansService;

  let planRepository: {
    createQueryBuilder: ReturnType<typeof vi.fn>;
    findOne: ReturnType<typeof vi.fn>;
    create: ReturnType<typeof vi.fn>;
    save: ReturnType<typeof vi.fn>;
  };
  let manager: {
    getRepository: ReturnType<typeof vi.fn>;
    query: ReturnType<typeof vi.fn>;
  };
  let dataSource: {
    transaction: ReturnType<typeof vi.fn>;
  };
  let auditLogsService: { record: ReturnType<typeof vi.fn> };

  beforeEach(async () => {
    planRepository = {
      createQueryBuilder: vi.fn(),
      findOne: vi.fn(),
      create: vi.fn((input: Partial<MembershipPlan>) => input as MembershipPlan),
      save: vi.fn(async (plan: MembershipPlan) => plan),
    };

    const qb = {
      where: vi.fn().mockReturnThis(),
      andWhere: vi.fn().mockReturnThis(),
      orderBy: vi.fn().mockReturnThis(),
      addOrderBy: vi.fn().mockReturnThis(),
      leftJoinAndSelect: vi.fn().mockReturnThis(),
      getOne: vi.fn().mockResolvedValue(buildPlan()),
      getMany: vi.fn().mockResolvedValue([buildPlan()]),
    };
    planRepository.createQueryBuilder.mockReturnValue(qb);

    manager = {
      getRepository: vi.fn(() => planRepository),
      query: vi.fn().mockResolvedValue([]),
    };

    dataSource = {
      transaction: vi.fn(
        async (work: (entityManager: unknown) => Promise<unknown>) =>
          work(manager),
      ),
    };

    auditLogsService = { record: vi.fn().mockResolvedValue(undefined) };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MembershipPlansService,
        {
          provide: getRepositoryToken(MembershipPlan),
          useValue: planRepository,
        },
        { provide: DataSource, useValue: dataSource },
        { provide: AuditLogsService, useValue: auditLogsService },
      ],
    }).compile();

    service = module.get<MembershipPlansService>(MembershipPlansService);
  });

  describe('create', () => {
    const dto: CreateMembershipPlanDto = {
      code: 'STD-MONTHLY',
      name: 'Standard Monthly',
      durationType: MembershipDuration.MONTHLY,
      price: '49.00',
      currency: 'usd',
    };

    it('creates an active public plan and records an audit event', async () => {
      const saved = buildPlan();
      planRepository.save.mockResolvedValue(saved);

      const result = await service.create(dto, ACTOR_ID);

      expect(result).toBe(saved);
        expect(planRepository.create).toHaveBeenCalledWith(
          expect.objectContaining({
            code: 'STD-MONTHLY',
            name: 'Standard Monthly',
            currency: 'USD',
            isActive: true,
            isPublic: true,
            sortOrder: 0,
          }),
        );
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: ACTOR_ID,
          action: 'membership_plan.created',
          entityType: 'MEMBERSHIP_PLAN',
          entityId: saved.id,
        }),
        manager,
      );
    });

    it('rejects an unsupported currency', async () => {
      await expect(
        service.create({ ...dto, currency: 'EUR' }, ACTOR_ID),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects a non-positive price', async () => {
      await expect(
        service.create({ ...dto, price: '0' }, ACTOR_ID),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects a custom plan without durationDays', async () => {
      await expect(
        service.create(
          { ...dto, durationType: MembershipDuration.CUSTOM },
          ACTOR_ID,
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects a duplicate plan code', async () => {
      planRepository.findOne.mockResolvedValue(buildPlan());

      await expect(service.create(dto, ACTOR_ID)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });

    it('maps a unique violation to a conflict', async () => {
      planRepository.save.mockRejectedValue({ code: '23505' });

      await expect(service.create(dto, ACTOR_ID)).rejects.toBeInstanceOf(
        ConflictException,
      );
    });
  });

  describe('findAll', () => {
    it('returns active public plans ordered by sort order', async () => {
      const plans = [buildPlan()];
      const qb = planRepository.createQueryBuilder();
      qb.getMany.mockResolvedValue(plans);

      const result = await service.findAll({ publicOnly: true });

      expect(result).toEqual(plans);
      expect(qb.where).toHaveBeenCalledWith('plan.isActive = :active', {
        active: true,
      });
      expect(qb.andWhere).toHaveBeenCalledWith('plan.isPublic = :isPublic', {
        isPublic: true,
      });
      expect(qb.orderBy).toHaveBeenCalledWith('plan.sortOrder', 'ASC');
    });

    it('applies a search filter', async () => {
      const qb = planRepository.createQueryBuilder();
      qb.getMany.mockResolvedValue([]);

      await service.findAll({ search: '  standard  ' });

      expect(qb.andWhere).toHaveBeenCalledWith(
        '(plan.code ILIKE :search OR plan.name ILIKE :search)',
        { search: '%standard%' },
      );
    });
  });

  describe('findOne', () => {
    it('returns an active public plan', async () => {
      const plan = buildPlan();
      const qb = planRepository.createQueryBuilder();
      qb.getOne.mockResolvedValue(plan);

      await expect(service.findOne(PLAN_ID)).resolves.toBe(plan);
      expect(qb.where).toHaveBeenCalledWith('plan.id = :id', { id: PLAN_ID });
      expect(qb.andWhere).toHaveBeenCalledWith('plan.isActive = :active', {
        active: true,
      });
    });

    it('includes non-public plans when publicOnly is false', async () => {
      const qb = planRepository.createQueryBuilder();
      qb.getOne.mockResolvedValue(buildPlan());

      await service.findOne(PLAN_ID, false);

      expect(qb.andWhere).not.toHaveBeenCalledWith(
        'plan.isPublic = :isPublic',
        expect.anything(),
      );
    });

    it('throws NotFoundException when the plan is missing', async () => {
      const qb = planRepository.createQueryBuilder();
      qb.getOne.mockResolvedValue(null);

      await expect(service.findOne(PLAN_ID)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('findOneForManagement', () => {
    it('returns a plan with benefits', async () => {
      const plan = buildPlan();
      planRepository.findOne.mockResolvedValue(plan);

      await expect(service.findOneForManagement(PLAN_ID)).resolves.toBe(plan);
      expect(planRepository.findOne).toHaveBeenCalledWith({
        where: { id: PLAN_ID },
        relations: { planBenefits: { benefit: true } },
      });
    });

    it('throws NotFoundException when the plan is missing', async () => {
      planRepository.findOne.mockResolvedValue(null);

      await expect(
        service.findOneForManagement(PLAN_ID),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('update', () => {
    const dto: UpdateMembershipPlanDto = {
      name: 'Standard Monthly Revised',
      price: '59.00',
    };

    it('updates provided fields and records an audit event', async () => {
      const plan = buildPlan();
      const saved = buildPlan({ name: 'Standard Monthly Revised' });
      planRepository.findOne.mockResolvedValue(plan);
      planRepository.save.mockResolvedValue(saved);

      const result = await service.update(PLAN_ID, dto, ACTOR_ID);

      expect(result).toBe(saved);
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: ACTOR_ID,
          action: 'membership_plan.updated',
          entityType: 'MEMBERSHIP_PLAN',
          entityId: PLAN_ID,
        }),
        manager,
      );
    });

    it('throws NotFoundException when the plan is missing', async () => {
      planRepository.findOne.mockResolvedValue(null);

      await expect(service.update(PLAN_ID, dto, ACTOR_ID)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('rejects durationDays for non-custom memberships', async () => {
      const plan = buildPlan();
      planRepository.findOne.mockResolvedValue(plan);

      await expect(
        service.update(PLAN_ID, { ...dto, durationDays: 30 }, ACTOR_ID),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rejects an invalid price', async () => {
      const plan = buildPlan();
      planRepository.findOne.mockResolvedValue(plan);

      await expect(
        service.update(PLAN_ID, { ...dto, price: 'abc' }, ACTOR_ID),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('maps a unique violation to a conflict', async () => {
      const plan = buildPlan();
      planRepository.findOne.mockResolvedValue(plan);
      planRepository.save.mockRejectedValue({ code: '23505' });

      await expect(
        service.update(PLAN_ID, dto, ACTOR_ID),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('deactivate', () => {
    it('deactivates a plan and records an audit event', async () => {
      const plan = buildPlan();
      const saved = buildPlan({ isActive: false });
      planRepository.findOne.mockResolvedValue(plan);
      planRepository.save.mockResolvedValue(saved);

      const result = await service.deactivate(PLAN_ID, ACTOR_ID);

      expect(result.isActive).toBe(false);
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          actorUserId: ACTOR_ID,
          action: 'membership_plan.deactivated',
          entityType: 'MEMBERSHIP_PLAN',
          entityId: PLAN_ID,
        }),
        manager,
      );
    });

    it('throws NotFoundException when the plan is missing', async () => {
      planRepository.findOne.mockResolvedValue(null);

      await expect(service.deactivate(PLAN_ID, ACTOR_ID)).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });
});
