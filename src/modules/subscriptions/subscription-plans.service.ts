import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectDataSource, InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';

import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import type { AuditRequestInfo } from '../../common/request-info.js';

import { SubscriptionPlan } from './entities/subscription-plan.entity.js';
import { SubscriptionPlanFeature } from './entities/subscription-plan-feature.entity.js';
import {
  CreateSubscriptionPlanDto,
  SubscriptionPlanFeatureDto,
} from './dto/create-subscription-plan.dto.js';
import { UpdateSubscriptionPlanDto } from './dto/update-subscription-plan.dto.js';

const AUDIT_ENTITY_TYPE = 'SUBSCRIPTION_PLAN';
const UNIQUE_VIOLATION = '23505';

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === UNIQUE_VIOLATION
  );
}

@Injectable()
export class SubscriptionPlansService {
  constructor(
    @InjectRepository(SubscriptionPlan)
    private readonly planRepository: Repository<SubscriptionPlan>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  private normalizeCurrency(currency: string): string {
    const normalized = currency.trim().toUpperCase();

    if (!['USD', 'KHR'].includes(normalized)) {
      throw new BadRequestException('Unsupported currency.');
    }

    return normalized;
  }

  private assertPrice(price: string): void {
    if (!/^\d+(\.\d{1,2})?$/.test(price) || Number(price) <= 0) {
      throw new BadRequestException('Subscription price must be positive.');
    }
  }

  private assertTrialDays(trialDays: number | undefined): void {
    if (trialDays !== undefined && trialDays > 0) {
      // The status enum has no trialing state yet. Rejecting trials avoids
      // silently treating an unpaid trial as active/paid access.
      throw new BadRequestException(
        'Free trial periods are not supported yet. Set trialDays to 0.',
      );
    }
  }

  private normalizeFeatures(
    features: SubscriptionPlanFeatureDto[] | undefined,
  ): Array<{
    code: string;
    name: string;
    description: string | null;
    isEnabled: boolean;
  }> {
    if (!features) {
      return [];
    }

    const seen = new Set<string>();

    return features.map((feature) => {
      const code = feature.code.trim().toUpperCase();
      const name = feature.name.trim();

      if (!code || !name) {
        throw new BadRequestException(
          'Feature code and name cannot be empty.',
        );
      }

      if (seen.has(code)) {
        throw new BadRequestException(
          `Duplicate subscription plan feature code: ${code}.`,
        );
      }

      seen.add(code);

      return {
        code,
        name,
        description: feature.description?.trim() || null,
        isEnabled: feature.isEnabled ?? true,
      };
    });
  }

  private snapshot(plan: SubscriptionPlan): Record<string, unknown> {
    return {
      code: plan.code,
      name: plan.name,
      description: plan.description,
      billingInterval: plan.billingInterval,
      intervalCount: plan.intervalCount,
      price: plan.price,
      currency: plan.currency,
      trialDays: plan.trialDays,
      isActive: plan.isActive,
      isPublic: plan.isPublic,
      sortOrder: plan.sortOrder,
      features: (plan.features ?? []).map((feature) => ({
        code: feature.code,
        name: feature.name,
        isEnabled: feature.isEnabled,
      })),
    };
  }

  private async assertCodeAvailable(
    manager: EntityManager,
    code: string,
    currentId?: string,
  ): Promise<void> {
    const repository = manager.getRepository(SubscriptionPlan);

    const existing = await repository.findOne({
      where: { code },
      withDeleted: true,
    });

    if (existing && existing.id !== currentId) {
      throw new ConflictException('Subscription plan code already exists.');
    }
  }

  private async saveFeatures(
    manager: EntityManager,
    planId: string,
    features: Array<{
      code: string;
      name: string;
      description: string | null;
      isEnabled: boolean;
    }>,
  ): Promise<void> {
    if (features.length === 0) {
      return;
    }

    const repository = manager.getRepository(SubscriptionPlanFeature);

    await repository.save(
      features.map((feature) =>
        repository.create({
          planId,
          ...feature,
        }),
      ),
    );
  }

  async create(
    dto: CreateSubscriptionPlanDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<SubscriptionPlan> {
    const code = dto.code.trim().toUpperCase();
    const name = dto.name.trim();
    const currency = this.normalizeCurrency(dto.currency);
    const trialDays = dto.trialDays ?? 0;
    const features = this.normalizeFeatures(dto.features);

    this.assertPrice(dto.price);
    this.assertTrialDays(trialDays);

    try {
      return await this.dataSource.transaction(async (manager) => {
        await this.assertCodeAvailable(manager, code);

        const repository = manager.getRepository(SubscriptionPlan);

        const plan = repository.create({
          code,
          name,
          description: dto.description?.trim() || null,
          billingInterval: dto.billingInterval,
          intervalCount: dto.intervalCount,
          price: dto.price,
          currency,
          trialDays,
          isActive: dto.isActive ?? true,
          isPublic: dto.isPublic ?? true,
          sortOrder: dto.sortOrder ?? 0,
        });

        const saved = await repository.save(plan);

        await this.saveFeatures(manager, saved.id, features);

        const loaded = await repository.findOneOrFail({
          where: { id: saved.id },
          relations: { features: true },
        });

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'subscription_plan.created',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: saved.id,
            description: `Subscription plan ${saved.code} created.`,
            newValues: this.snapshot(loaded),
            ...requestInfo,
          },
          manager,
        );

        return loaded;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'Subscription plan code already exists.',
        );
      }

      throw error;
    }
  }

  async findAll(
    options: { publicOnly?: boolean; search?: string } = {},
  ): Promise<SubscriptionPlan[]> {
    const publicOnly = options.publicOnly ?? true;

    const query = this.planRepository
      .createQueryBuilder('plan')
      .leftJoinAndSelect('plan.features', 'feature')
      .where('plan.isActive = :active', { active: true });

    if (publicOnly) {
      query.andWhere('plan.isPublic = :isPublic', { isPublic: true });
    }

    const search = options.search?.trim();

    if (search) {
      query.andWhere(
        '(plan.code ILIKE :search OR plan.name ILIKE :search)',
        { search: `%${search}%` },
      );
    }

    return query
      .orderBy('plan.sortOrder', 'ASC')
      .addOrderBy('plan.createdAt', 'DESC')
      .getMany();
  }

  async findOne(
    id: string,
    publicOnly = true,
  ): Promise<SubscriptionPlan> {
    const query = this.planRepository
      .createQueryBuilder('plan')
      .leftJoinAndSelect('plan.features', 'feature')
      .where('plan.id = :id', { id })
      .andWhere('plan.isActive = :active', { active: true });

    if (publicOnly) {
      query.andWhere('plan.isPublic = :isPublic', { isPublic: true });
    }

    const plan = await query.getOne();

    if (!plan) {
      throw new NotFoundException('Subscription plan not found.');
    }

    return plan;
  }

  async findOneForManagement(id: string): Promise<SubscriptionPlan> {
    const plan = await this.planRepository.findOne({
      where: { id },
      relations: { features: true },
    });

    if (!plan) {
      throw new NotFoundException('Subscription plan not found.');
    }

    return plan;
  }

  async update(
    id: string,
    dto: UpdateSubscriptionPlanDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<SubscriptionPlan> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const repository = manager.getRepository(SubscriptionPlan);
        const featureRepository = manager.getRepository(
          SubscriptionPlanFeature,
        );

        const plan = await repository.findOne({
          where: { id },
          relations: { features: true },
        });

        if (!plan) {
          throw new NotFoundException('Subscription plan not found.');
        }

        const oldValues = this.snapshot(plan);
        const nextCode =
          dto.code !== undefined
            ? dto.code.trim().toUpperCase()
            : plan.code;
        const nextName =
          dto.name !== undefined ? dto.name.trim() : plan.name;

        if (dto.price !== undefined) {
          this.assertPrice(dto.price);
        }

        if (dto.trialDays !== undefined) {
          this.assertTrialDays(dto.trialDays);
        }

        if (dto.currency !== undefined) {
          this.normalizeCurrency(dto.currency);
        }

        if (nextCode !== plan.code) {
          await this.assertCodeAvailable(manager, nextCode, plan.id);
        }

        const features =
          dto.features !== undefined
            ? this.normalizeFeatures(dto.features)
            : null;

        plan.code = nextCode;
        plan.name = nextName;

        if (dto.description !== undefined) {
          plan.description = dto.description?.trim() || null;
        }

        if (dto.billingInterval !== undefined) {
          plan.billingInterval = dto.billingInterval;
        }

        if (dto.intervalCount !== undefined) {
          plan.intervalCount = dto.intervalCount;
        }

        if (dto.price !== undefined) {
          plan.price = dto.price;
        }

        if (dto.currency !== undefined) {
          plan.currency = this.normalizeCurrency(dto.currency);
        }

        if (dto.trialDays !== undefined) {
          plan.trialDays = dto.trialDays;
        }

        if (dto.isActive !== undefined) {
          plan.isActive = dto.isActive;
        }

        if (dto.isPublic !== undefined) {
          plan.isPublic = dto.isPublic;
        }

        if (dto.sortOrder !== undefined) {
          plan.sortOrder = dto.sortOrder;
        }

        const saved = await repository.save(plan);

        if (features !== null) {
          await featureRepository.delete({ planId: saved.id });
          await this.saveFeatures(manager, saved.id, features);
        }

        const loaded = await repository.findOneOrFail({
          where: { id: saved.id },
          relations: { features: true },
        });

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'subscription_plan.updated',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: saved.id,
            description: `Subscription plan ${saved.code} updated.`,
            oldValues,
            newValues: this.snapshot(loaded),
            ...requestInfo,
          },
          manager,
        );

        return loaded;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'Subscription plan code already exists.',
        );
      }

      throw error;
    }
  }

  async deactivate(
    id: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<SubscriptionPlan> {
    return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(SubscriptionPlan);

      const plan = await repository.findOne({
        where: { id },
        relations: { features: true },
      });

      if (!plan) {
        throw new NotFoundException('Subscription plan not found.');
      }

      const oldValues = this.snapshot(plan);

      plan.isActive = false;

      const saved = await repository.save(plan);

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'subscription_plan.deactivated',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: saved.id,
          description: `Subscription plan ${saved.code} deactivated.`,
          oldValues,
          newValues: this.snapshot(plan),
          ...requestInfo,
        },
        manager,
      );

      return saved;
    });
  }
}
