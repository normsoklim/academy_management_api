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

import { MembershipPlan } from './entities/membership-plan.entity.js';
import { CreateMembershipPlanDto } from './dto/create-membership-plan.dto.js';
import { UpdateMembershipPlanDto } from './dto/update-membership-plan.dto.js';
import { MembershipDuration } from './enums/membership-duration.enum.js';

const AUDIT_ENTITY_TYPE = 'MEMBERSHIP_PLAN';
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
export class MembershipPlansService {
  constructor(
    @InjectRepository(MembershipPlan)
    private readonly planRepository: Repository<MembershipPlan>,
    @InjectDataSource()
    private readonly dataSource: DataSource,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  private normalizeCurrency(currency: string): string {
    const normalized = currency.trim().toUpperCase();

    if (!['USD', 'KHR'].includes(normalized)) {
      throw new BadRequestException('Unsupported membership currency.');
    }

    return normalized;
  }

  private assertPrice(price: string): void {
    if (!/^\d+(\.\d{1,2})?$/.test(price) || Number(price) <= 0) {
      throw new BadRequestException('Membership price must be positive.');
    }
  }

  private assertDuration(
    durationType: MembershipDuration,
    durationDays: number | null,
    durationDaysProvided: boolean,
  ): void {
    if (durationType === MembershipDuration.CUSTOM) {
      if (!durationDays || durationDays < 1) {
        throw new BadRequestException(
          'Custom membership requires durationDays.',
        );
      }

      return;
    }

    if (durationDaysProvided && durationDays !== null) {
      throw new BadRequestException(
        'durationDays is only allowed for custom memberships.',
      );
    }
  }

  private snapshot(plan: MembershipPlan): Record<string, unknown> {
    return {
      code: plan.code,
      name: plan.name,
      durationType: plan.durationType,
      durationDays: plan.durationDays,
      price: plan.price,
      currency: plan.currency,
      isActive: plan.isActive,
      isPublic: plan.isPublic,
      sortOrder: plan.sortOrder,
    };
  }

  private async assertCodeAndNameAvailable(
    manager: EntityManager,
    code: string,
    name: string,
    currentId?: string,
  ): Promise<void> {
    const repository = manager.getRepository(MembershipPlan);

    const existingCode = await repository.findOne({
      where: { code },
      withDeleted: true,
    });

    if (existingCode && existingCode.id !== currentId) {
      throw new ConflictException('Membership plan code already exists.');
    }

    const existingName = await repository.findOne({
      where: { name },
      withDeleted: true,
    });

    if (existingName && existingName.id !== currentId) {
      throw new ConflictException('Membership plan name already exists.');
    }
  }

  async create(
    dto: CreateMembershipPlanDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<MembershipPlan> {
    const code = dto.code.trim().toUpperCase();
    const name = dto.name.trim();
    const currency = this.normalizeCurrency(dto.currency);

    this.assertPrice(dto.price);
    this.assertDuration(
      dto.durationType,
      dto.durationDays ?? null,
      dto.durationDays !== undefined,
    );

    try {
      return await this.dataSource.transaction(async (manager) => {
        await this.assertCodeAndNameAvailable(manager, code, name);

        const repository = manager.getRepository(MembershipPlan);

        const plan = repository.create({
          code,
          name,
          description: dto.description ?? null,
          durationType: dto.durationType,
          durationDays:
            dto.durationType === MembershipDuration.CUSTOM
              ? (dto.durationDays ?? null)
              : null,
          price: dto.price,
          currency,
          isActive: dto.isActive ?? true,
          isPublic: dto.isPublic ?? true,
          sortOrder: dto.sortOrder ?? 0,
        });

        const saved = await repository.save(plan);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'membership_plan.created',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: saved.id,
            description: `Membership plan ${saved.code} created.`,
            newValues: this.snapshot(saved),
            ...requestInfo,
          },
          manager,
        );

        return saved;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'Membership plan code or name already exists.',
        );
      }

      throw error;
    }
  }

  async findAll(
    options: { publicOnly?: boolean; search?: string } = {},
  ): Promise<MembershipPlan[]> {
    const publicOnly = options.publicOnly ?? true;

    const query = this.planRepository
      .createQueryBuilder('plan')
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
  ): Promise<MembershipPlan> {
    const query = this.planRepository
      .createQueryBuilder('plan')
      .leftJoinAndSelect('plan.planBenefits', 'planBenefit')
      .leftJoinAndSelect('planBenefit.benefit', 'benefit')
      .where('plan.id = :id', { id })
      .andWhere('plan.isActive = :active', { active: true });

    if (publicOnly) {
      query.andWhere('plan.isPublic = :isPublic', { isPublic: true });
    }

    const plan = await query.getOne();

    if (!plan) {
      throw new NotFoundException('Membership plan not found.');
    }

    return plan;
  }

  async findOneForManagement(id: string): Promise<MembershipPlan> {
    const plan = await this.planRepository.findOne({
      where: { id },
      relations: {
        planBenefits: {
          benefit: true,
        },
      },
    });

    if (!plan) {
      throw new NotFoundException('Membership plan not found.');
    }

    return plan;
  }

  async update(
    id: string,
    dto: UpdateMembershipPlanDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<MembershipPlan> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const repository = manager.getRepository(MembershipPlan);

        const plan = await repository.findOne({ where: { id } });

        if (!plan) {
          throw new NotFoundException('Membership plan not found.');
        }

        const oldValues = this.snapshot(plan);

        const nextCode =
          dto.code !== undefined
            ? dto.code.trim().toUpperCase()
            : plan.code;
        const nextName =
          dto.name !== undefined ? dto.name.trim() : plan.name;
        const nextDurationType = dto.durationType ?? plan.durationType;

        if (
          dto.durationDays !== undefined &&
          dto.durationDays !== null &&
          nextDurationType !== MembershipDuration.CUSTOM
        ) {
          throw new BadRequestException(
            'durationDays is only allowed for custom memberships.',
          );
        }

        const nextDurationDays =
          nextDurationType === MembershipDuration.CUSTOM
            ? dto.durationDays !== undefined
              ? dto.durationDays
              : plan.durationDays
            : null;

        if (dto.price !== undefined) {
          this.assertPrice(dto.price);
        }

        if (dto.currency !== undefined) {
          this.normalizeCurrency(dto.currency);
        }

        this.assertDuration(
          nextDurationType,
          nextDurationDays,
          dto.durationDays !== undefined,
        );

        if (nextCode !== plan.code || nextName !== plan.name) {
          await this.assertCodeAndNameAvailable(
            manager,
            nextCode,
            nextName,
            plan.id,
          );
        }

        plan.code = nextCode;
        plan.name = nextName;
        plan.durationType = nextDurationType;
        plan.durationDays = nextDurationDays;

        if (dto.description !== undefined) {
          plan.description = dto.description;
        }

        if (dto.price !== undefined) {
          plan.price = dto.price;
        }

        if (dto.currency !== undefined) {
          plan.currency = this.normalizeCurrency(dto.currency);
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

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'membership_plan.updated',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: saved.id,
            description: `Membership plan ${saved.code} updated.`,
            oldValues,
            newValues: this.snapshot(saved),
            ...requestInfo,
          },
          manager,
        );

        return saved;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'Membership plan code or name already exists.',
        );
      }

      throw error;
    }
  }

  async deactivate(
    id: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<MembershipPlan> {
    return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(MembershipPlan);

      const plan = await repository.findOne({ where: { id } });

      if (!plan) {
        throw new NotFoundException('Membership plan not found.');
      }

      const oldValues = this.snapshot(plan);

      plan.isActive = false;

      const saved = await repository.save(plan);

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'membership_plan.deactivated',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: saved.id,
          description: `Membership plan ${saved.code} deactivated.`,
          oldValues,
          newValues: this.snapshot(saved),
          ...requestInfo,
        },
        manager,
      );

      return saved;
    });
  }
}
