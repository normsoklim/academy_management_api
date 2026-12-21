import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Not, Repository } from 'typeorm';

import { Promotion } from './entities/promotion.entity.js';
import { PromotionGroupTier } from './entities/promotion-group-tier.entity.js';
import { PromotionUsage } from './entities/promotion-usage.entity.js';
import { PromotionCourse } from './entities/promotion-course.entity.js';
import { PromotionCategory } from './entities/promotion-category.entity.js';
import { PromotionBatch } from './entities/promotion-batch.entity.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import type { AuditRequestInfo } from '../../common/request-info.js';

import { CreatePromotionDto } from './dto/create-promotion.dto.js';
import { UpdatePromotionDto } from './dto/update-promotion.dto.js';
import { QueryPromotionsDto } from './dto/query-promotions.dto.js';
import { PromotionEligibilityDto } from './dto/promotion-eligibility.dto.js';

import { PromotionType } from './enums/promotion-type.enum.js';
import { PromotionStatus } from './enums/promotion-status.enum.js';
import { DiscountType } from './enums/discount-type.enum.js';
import { PromotionUsageStatus } from './enums/promotion-usage-status.enum.js';

/** PostgreSQL error code for a unique-constraint violation. */
const UNIQUE_VIOLATION = '23505';

const AUDIT_ENTITY_TYPE = 'PROMOTION';

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === UNIQUE_VIOLATION
  );
}

interface GroupTierInput {
  minParticipants: number;
  maxParticipants?: number | null;
  discountType: DiscountType;
  discountValue: number;
}

interface PromotionValidationInput {
  type: PromotionType;
  discountType: DiscountType;
  discountValue: string | null;
  startAt: Date;
  endAt: Date;
  minQuantity: number | null;
  minOrderAmount: string | null;
  maxDiscountAmount: string | null;
  usageLimit: number | null;
  usageLimitPerUser: number | null;
  buyQuantity: number | null;
  freeQuantity: number | null;
  groupTiers: GroupTierInput[];
}

export interface PromotionResponse
  extends Omit<
    Promotion,
    'courses' | 'categories' | 'batches' | 'groupTiers'
  > {
  groupTiers: PromotionGroupTier[];
  eligibility: {
    courseIds: string[];
    categoryIds: string[];
    batchIds: string[];
  };
}

@Injectable()
export class PromotionsService {
  constructor(
    @InjectRepository(Promotion)
    private readonly promotionRepository: Repository<Promotion>,

    private readonly dataSource: DataSource,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  /**
   * Audit snapshot. Long free-text fields are kept because promotion terms
   * are the record administrators are expected to audit.
   */
  private snapshotPromotion(promotion: Promotion): Record<string, unknown> {
    return {
      name: promotion.name,
      code: promotion.code,
      description: promotion.description,
      type: promotion.type,
      discountType: promotion.discountType,
      discountValue: promotion.discountValue,
      currency: promotion.currency,
      startAt: promotion.startAt,
      endAt: promotion.endAt,
      minQuantity: promotion.minQuantity,
      minOrderAmount: promotion.minOrderAmount,
      maxDiscountAmount: promotion.maxDiscountAmount,
      usageLimit: promotion.usageLimit,
      usageLimitPerUser: promotion.usageLimitPerUser,
      buyQuantity: promotion.buyQuantity,
      freeQuantity: promotion.freeQuantity,
      priority: promotion.priority,
      status: promotion.status,
    };
  }

  private normalizeCode(code?: string | null): string | null {
    if (code === undefined || code === null) {
      return null;
    }

    const normalized = code.trim().toUpperCase();

    return normalized.length > 0 ? normalized : null;
  }

  private isDiscountTypeCompatible(
    type: PromotionType,
    discountType: DiscountType,
  ): boolean {
    switch (type) {
      case PromotionType.PERCENTAGE:
        return discountType === DiscountType.PERCENTAGE;
      case PromotionType.FIXED_AMOUNT:
        return discountType === DiscountType.FIXED_AMOUNT;
      case PromotionType.BOGO:
        return discountType === DiscountType.BOGO;
      case PromotionType.EARLY_BIRD:
        return (
          discountType === DiscountType.PERCENTAGE ||
          discountType === DiscountType.FIXED_AMOUNT
        );
      case PromotionType.GROUP:
        return discountType === DiscountType.NONE;
      default:
        return false;
    }
  }

  private resolveDiscountType(
    type: PromotionType,
    discountType?: DiscountType,
  ): DiscountType {
    if (type === PromotionType.GROUP) {
      if (
        discountType !== undefined &&
        discountType !== DiscountType.NONE
      ) {
        throw new BadRequestException(
          'Group promotions must use discountType NONE.',
        );
      }

      return DiscountType.NONE;
    }

    if (type === PromotionType.BOGO) {
      if (
        discountType !== undefined &&
        discountType !== DiscountType.BOGO
      ) {
        throw new BadRequestException(
          'BOGO promotions must use discountType BOGO.',
        );
      }

      return DiscountType.BOGO;
    }

    if (!discountType) {
      throw new BadRequestException(
        'discountType is required for this promotion type.',
      );
    }

    if (!this.isDiscountTypeCompatible(type, discountType)) {
      throw new BadRequestException(
        `discountType is not compatible with promotion type ${type}.`,
      );
    }

    return discountType;
  }

  private resolveDiscountTypeForUpdate(
    type: PromotionType,
    promotion: Promotion,
    dto: UpdatePromotionDto,
  ): DiscountType {
    if (type === PromotionType.GROUP) {
      if (
        dto.discountType !== undefined &&
        dto.discountType !== DiscountType.NONE
      ) {
        throw new BadRequestException(
          'Group promotions must use discountType NONE.',
        );
      }

      return DiscountType.NONE;
    }

    if (type === PromotionType.BOGO) {
      if (
        dto.discountType !== undefined &&
        dto.discountType !== DiscountType.BOGO
      ) {
        throw new BadRequestException(
          'BOGO promotions must use discountType BOGO.',
        );
      }

      return DiscountType.BOGO;
    }

    if (dto.discountType !== undefined) {
      if (!this.isDiscountTypeCompatible(type, dto.discountType)) {
        throw new BadRequestException(
          `discountType is not compatible with promotion type ${type}.`,
        );
      }

      return dto.discountType;
    }

    if (this.isDiscountTypeCompatible(type, promotion.discountType)) {
      return promotion.discountType;
    }

    throw new BadRequestException(
      'discountType is required for this promotion type.',
    );
  }

  private validateGroupTiers(tiers: GroupTierInput[]): void {
    const sorted = [...tiers].sort(
      (a, b) => a.minParticipants - b.minParticipants,
    );

    for (const tier of sorted) {
      if (tier.minParticipants < 1) {
        throw new BadRequestException(
          'Group tier minParticipants must be at least 1.',
        );
      }

      if (
        tier.maxParticipants !== undefined &&
        tier.maxParticipants !== null &&
        tier.maxParticipants < tier.minParticipants
      ) {
        throw new BadRequestException(
          'Group tier maxParticipants must be greater than or equal to minParticipants.',
        );
      }

      if (
        tier.discountType !== DiscountType.PERCENTAGE &&
        tier.discountType !== DiscountType.FIXED_AMOUNT
      ) {
        throw new BadRequestException(
          'Group tier discountType must be PERCENTAGE or FIXED_AMOUNT.',
        );
      }

      if (
        !Number.isFinite(tier.discountValue) ||
        tier.discountValue <= 0
      ) {
        throw new BadRequestException(
          'Group tier discountValue must be greater than 0.',
        );
      }

      if (
        tier.discountType === DiscountType.PERCENTAGE &&
        tier.discountValue > 100
      ) {
        throw new BadRequestException(
          'Group tier percentage discount cannot exceed 100.',
        );
      }
    }

    for (let index = 0; index < sorted.length - 1; index++) {
      const current = sorted[index];
      const next = sorted[index + 1];

      if (
        current.maxParticipants === undefined ||
        current.maxParticipants === null ||
        current.maxParticipants >= next.minParticipants
      ) {
        throw new BadRequestException(
          'Group tiers must not overlap and must define a maximum before the next tier.',
        );
      }
    }
  }

  private validatePromotion(input: PromotionValidationInput): void {
    if (input.endAt.getTime() <= input.startAt.getTime()) {
      throw new BadRequestException('endAt must be after startAt.');
    }

    if (input.type === PromotionType.GROUP) {
      if (input.discountValue !== null) {
        throw new BadRequestException(
          'Group promotions define discounts per tier and must not set discountValue.',
        );
      }

      if (input.groupTiers.length === 0) {
        throw new BadRequestException(
          'Group promotions require at least one participant tier.',
        );
      }

      this.validateGroupTiers(input.groupTiers);
    } else {
      if (input.groupTiers.length > 0) {
        throw new BadRequestException(
          'Only group promotions can define participant tiers.',
        );
      }

      if (input.type === PromotionType.BOGO) {
        if (input.discountValue !== null) {
          throw new BadRequestException(
            'BOGO promotions must not set discountValue.',
          );
        }

        if (
          input.buyQuantity === null ||
          input.freeQuantity === null
        ) {
          throw new BadRequestException(
            'BOGO promotions require buyQuantity and freeQuantity.',
          );
        }

        if (input.buyQuantity < 1 || input.freeQuantity < 1) {
          throw new BadRequestException(
            'BOGO quantities must be at least 1.',
          );
        }
      } else {
        if (
          input.buyQuantity !== null ||
          input.freeQuantity !== null
        ) {
          throw new BadRequestException(
            'Only BOGO promotions can define buyQuantity and freeQuantity.',
          );
        }

        if (input.discountValue === null) {
          throw new BadRequestException(
            'discountValue is required for this promotion type.',
          );
        }

        const value = Number(input.discountValue);

        if (!Number.isFinite(value) || value <= 0) {
          throw new BadRequestException(
            'discountValue must be greater than 0.',
          );
        }

        if (
          input.discountType === DiscountType.PERCENTAGE &&
          value > 100
        ) {
          throw new BadRequestException(
            'Percentage discount cannot exceed 100.',
          );
        }
      }
    }

    if (input.minQuantity !== null && input.minQuantity < 1) {
      throw new BadRequestException('minQuantity must be at least 1.');
    }

    if (
      input.minOrderAmount !== null &&
      Number(input.minOrderAmount) < 0
    ) {
      throw new BadRequestException(
        'minOrderAmount cannot be negative.',
      );
    }

    if (
      input.maxDiscountAmount !== null &&
      Number(input.maxDiscountAmount) <= 0
    ) {
      throw new BadRequestException(
        'maxDiscountAmount must be greater than 0.',
      );
    }

    if (input.usageLimit !== null && input.usageLimit < 1) {
      throw new BadRequestException('usageLimit must be at least 1.');
    }

    if (
      input.usageLimitPerUser !== null &&
      input.usageLimitPerUser < 1
    ) {
      throw new BadRequestException(
        'usageLimitPerUser must be at least 1.',
      );
    }

    if (
      input.usageLimit !== null &&
      input.usageLimitPerUser !== null &&
      input.usageLimitPerUser > input.usageLimit
    ) {
      throw new BadRequestException(
        'usageLimitPerUser cannot exceed usageLimit.',
      );
    }
  }

  private async ensureCodeAvailable(
    manager: EntityManager,
    code: string | null,
    excludeId?: string,
  ): Promise<void> {
    if (!code) {
      return;
    }

    const query = manager
      .getRepository(Promotion)
      .createQueryBuilder('promotion')
      .withDeleted()
      .where('promotion.code = :code', { code });

    if (excludeId) {
      query.andWhere('promotion.id != :excludeId', { excludeId });
    }

    const existing = await query.getOne();

    if (existing) {
      throw new ConflictException('Promotion code already exists.');
    }
  }

  private async hasUsage(
    manager: EntityManager,
    promotionId: string,
  ): Promise<boolean> {
    const count = await manager.getRepository(PromotionUsage).count({
      where: {
        promotionId,
        status: Not(PromotionUsageStatus.RELEASED),
      },
    });

    return count > 0;
  }

  private async saveGroupTiers(
    manager: EntityManager,
    promotionId: string,
    tiers: GroupTierInput[],
  ): Promise<void> {
    const repository = manager.getRepository(PromotionGroupTier);

    await repository.delete({ promotionId });

    if (tiers.length === 0) {
      return;
    }

    const rows = tiers.map((tier) =>
      repository.create({
        promotionId,
        minParticipants: tier.minParticipants,
        maxParticipants: tier.maxParticipants ?? null,
        discountType: tier.discountType,
        discountValue: tier.discountValue.toFixed(2),
      }),
    );

    await repository.save(rows);
  }

  private async saveEligibility(
    manager: EntityManager,
    promotionId: string,
    eligibility: PromotionEligibilityDto,
  ): Promise<void> {
    const courseRepository = manager.getRepository(PromotionCourse);
    const categoryRepository = manager.getRepository(PromotionCategory);
    const batchRepository = manager.getRepository(PromotionBatch);

    await courseRepository.delete({ promotionId });
    await categoryRepository.delete({ promotionId });
    await batchRepository.delete({ promotionId });

    const courseIds = eligibility.courseIds ?? [];
    const categoryIds = eligibility.categoryIds ?? [];
    const batchIds = eligibility.batchIds ?? [];

    if (courseIds.length > 0) {
      await courseRepository.save(
        courseIds.map((courseId) =>
          courseRepository.create({ promotionId, courseId }),
        ),
      );
    }

    if (categoryIds.length > 0) {
      await categoryRepository.save(
        categoryIds.map((categoryId) =>
          categoryRepository.create({ promotionId, categoryId }),
        ),
      );
    }

    if (batchIds.length > 0) {
      await batchRepository.save(
        batchIds.map((batchId) =>
          batchRepository.create({ promotionId, batchId }),
        ),
      );
    }
  }

  private toPromotionResponse(promotion: Promotion): PromotionResponse {
    const { courses, categories, batches, groupTiers, ...rest } =
      promotion;

    return {
      ...rest,
      groupTiers: [...(groupTiers ?? [])].sort(
        (a, b) => a.minParticipants - b.minParticipants,
      ),
      eligibility: {
        courseIds: (courses ?? []).map((item) => item.courseId),
        categoryIds: (categories ?? []).map((item) => item.categoryId),
        batchIds: (batches ?? []).map((item) => item.batchId),
      },
    };
  }

  private async loadPromotion(
    manager: EntityManager,
    id: string,
  ): Promise<PromotionResponse> {
    const promotion = await manager.getRepository(Promotion).findOne({
      where: { id },
      relations: {
        groupTiers: true,
        courses: true,
        categories: true,
        batches: true,
      },
    });

    if (!promotion) {
      throw new NotFoundException('Promotion not found.');
    }

    return this.toPromotionResponse(promotion);
  }

  async create(
    dto: CreatePromotionDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<PromotionResponse> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const promotionRepository = manager.getRepository(Promotion);

        const type = dto.type;
        const discountType = this.resolveDiscountType(
          type,
          dto.discountType,
        );

        if (
          type !== PromotionType.GROUP &&
          dto.groupTiers !== undefined
        ) {
          throw new BadRequestException(
            'Only group promotions can define participant tiers.',
          );
        }

        if (
          type !== PromotionType.BOGO &&
          (dto.buyQuantity !== undefined ||
            dto.freeQuantity !== undefined)
        ) {
          throw new BadRequestException(
            'Only BOGO promotions can define buyQuantity and freeQuantity.',
          );
        }

        const code = this.normalizeCode(dto.code);
        const startAt = new Date(dto.startAt);
        const endAt = new Date(dto.endAt);
        const discountValue =
          dto.discountValue !== undefined
            ? dto.discountValue.toFixed(2)
            : null;
        const buyQuantity =
          type === PromotionType.BOGO
            ? (dto.buyQuantity ?? null)
            : null;
        const freeQuantity =
          type === PromotionType.BOGO
            ? (dto.freeQuantity ?? null)
            : null;
        const groupTiers =
          type === PromotionType.GROUP
            ? (dto.groupTiers ?? [])
            : [];

        this.validatePromotion({
          type,
          discountType,
          discountValue,
          startAt,
          endAt,
          minQuantity: dto.minQuantity ?? null,
          minOrderAmount:
            dto.minOrderAmount !== undefined
              ? dto.minOrderAmount.toFixed(2)
              : null,
          maxDiscountAmount:
            dto.maxDiscountAmount !== undefined
              ? dto.maxDiscountAmount.toFixed(2)
              : null,
          usageLimit: dto.usageLimit ?? null,
          usageLimitPerUser: dto.usageLimitPerUser ?? null,
          buyQuantity,
          freeQuantity,
          groupTiers,
        });

        await this.ensureCodeAvailable(manager, code);

        const promotion = promotionRepository.create({
          name: dto.name,
          code,
          description: dto.description ?? null,
          type,
          discountType,
          discountValue,
          currency: dto.currency ?? 'USD',
          startAt,
          endAt,
          minQuantity: dto.minQuantity ?? null,
          minOrderAmount:
            dto.minOrderAmount !== undefined
              ? dto.minOrderAmount.toFixed(2)
              : null,
          maxDiscountAmount:
            dto.maxDiscountAmount !== undefined
              ? dto.maxDiscountAmount.toFixed(2)
              : null,
          usageLimit: dto.usageLimit ?? null,
          usageLimitPerUser: dto.usageLimitPerUser ?? null,
          buyQuantity,
          freeQuantity,
          priority: dto.priority ?? 0,
          status: PromotionStatus.DRAFT,
          createdBy: actorUserId,
        });

        const saved = await promotionRepository.save(promotion);

        if (type === PromotionType.GROUP) {
          await this.saveGroupTiers(manager, saved.id, groupTiers);
        }

        if (dto.eligibility) {
          await this.saveEligibility(
            manager,
            saved.id,
            dto.eligibility,
          );
        }

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'PROMOTION_CREATED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: saved.id,
            description: 'Promotion created.',
            newValues: this.snapshotPromotion(saved),
            ...requestInfo,
          },
          manager,
        );

        return this.loadPromotion(manager, saved.id);
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Promotion code already exists.');
      }

      throw error;
    }
  }

  async findAll(query: QueryPromotionsDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    const queryBuilder = this.promotionRepository
      .createQueryBuilder('promotion')
      .orderBy('promotion.createdAt', 'DESC');

    const search = query.search?.trim();

    if (search) {
      queryBuilder.andWhere(
        '(promotion.name ILIKE :search OR promotion.code ILIKE :search)',
        { search: `%${search}%` },
      );
    }

    if (query.type) {
      queryBuilder.andWhere('promotion.type = :type', {
        type: query.type,
      });
    }

    if (query.status) {
      queryBuilder.andWhere('promotion.status = :status', {
        status: query.status,
      });
    }

    if (query.code) {
      queryBuilder.andWhere('promotion.code = :code', {
        code: query.code,
      });
    }

    const [data, total] = await queryBuilder
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      data,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findOne(id: string): Promise<PromotionResponse> {
    const promotion = await this.promotionRepository.findOne({
      where: { id },
      relations: {
        groupTiers: true,
        courses: true,
        categories: true,
        batches: true,
      },
    });

    if (!promotion) {
      throw new NotFoundException('Promotion not found.');
    }

    return this.toPromotionResponse(promotion);
  }

  async update(
    id: string,
    dto: UpdatePromotionDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<PromotionResponse> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const promotionRepository = manager.getRepository(Promotion);

        const promotion = await promotionRepository.findOne({
          where: { id },
          lock: { mode: 'pessimistic_write' },
        });

        if (!promotion) {
          throw new NotFoundException('Promotion not found.');
        }

        if (promotion.status === PromotionStatus.DISABLED) {
          throw new BadRequestException(
            'Disabled promotions cannot be modified.',
          );
        }

        if (await this.hasUsage(manager, id)) {
          throw new BadRequestException(
            'Promotions that have been used cannot be modified. Disable the promotion and create a new one instead.',
          );
        }

        const type = dto.type ?? promotion.type;
        const discountType = this.resolveDiscountTypeForUpdate(
          type,
          promotion,
          dto,
        );

        if (
          type !== PromotionType.GROUP &&
          dto.groupTiers !== undefined
        ) {
          throw new BadRequestException(
            'Only group promotions can define participant tiers.',
          );
        }

        if (
          type !== PromotionType.BOGO &&
          (dto.buyQuantity !== undefined ||
            dto.freeQuantity !== undefined)
        ) {
          throw new BadRequestException(
            'Only BOGO promotions can define buyQuantity and freeQuantity.',
          );
        }

        const code =
          dto.code !== undefined
            ? this.normalizeCode(dto.code)
            : promotion.code;
        const startAt = dto.startAt
          ? new Date(dto.startAt)
          : promotion.startAt;
        const endAt = dto.endAt
          ? new Date(dto.endAt)
          : promotion.endAt;
        const discountValue =
          dto.discountValue !== undefined
            ? dto.discountValue.toFixed(2)
            : type === PromotionType.GROUP ||
                type === PromotionType.BOGO
              ? null
              : promotion.discountValue;
        const buyQuantity =
          type === PromotionType.BOGO
            ? (dto.buyQuantity ?? promotion.buyQuantity)
            : null;
        const freeQuantity =
          type === PromotionType.BOGO
            ? (dto.freeQuantity ?? promotion.freeQuantity)
            : null;

        let groupTiers: GroupTierInput[] = [];

        if (type === PromotionType.GROUP) {
          if (dto.groupTiers !== undefined) {
            groupTiers = dto.groupTiers;
          } else {
            const existingTiers = await manager
              .getRepository(PromotionGroupTier)
              .find({ where: { promotionId: id } });

            groupTiers = existingTiers.map((tier) => ({
              minParticipants: tier.minParticipants,
              maxParticipants: tier.maxParticipants,
              discountType: tier.discountType,
              discountValue: Number(tier.discountValue),
            }));
          }
        }

        const minQuantity =
          dto.minQuantity !== undefined
            ? dto.minQuantity
            : promotion.minQuantity;
        const minOrderAmount =
          dto.minOrderAmount !== undefined
            ? dto.minOrderAmount.toFixed(2)
            : promotion.minOrderAmount;
        const maxDiscountAmount =
          dto.maxDiscountAmount !== undefined
            ? dto.maxDiscountAmount.toFixed(2)
            : promotion.maxDiscountAmount;
        const usageLimit =
          dto.usageLimit !== undefined
            ? dto.usageLimit
            : promotion.usageLimit;
        const usageLimitPerUser =
          dto.usageLimitPerUser !== undefined
            ? dto.usageLimitPerUser
            : promotion.usageLimitPerUser;

        this.validatePromotion({
          type,
          discountType,
          discountValue,
          startAt,
          endAt,
          minQuantity,
          minOrderAmount,
          maxDiscountAmount,
          usageLimit,
          usageLimitPerUser,
          buyQuantity,
          freeQuantity,
          groupTiers,
        });

        await this.ensureCodeAvailable(manager, code, id);

        const oldValues = this.snapshotPromotion(promotion);

        promotion.name = dto.name ?? promotion.name;
        promotion.code = code;
        promotion.description =
          dto.description !== undefined
            ? dto.description
            : promotion.description;
        promotion.type = type;
        promotion.discountType = discountType;
        promotion.discountValue = discountValue;
        promotion.currency = dto.currency ?? promotion.currency;
        promotion.startAt = startAt;
        promotion.endAt = endAt;
        promotion.minQuantity = minQuantity;
        promotion.minOrderAmount = minOrderAmount;
        promotion.maxDiscountAmount = maxDiscountAmount;
        promotion.usageLimit = usageLimit;
        promotion.usageLimitPerUser = usageLimitPerUser;
        promotion.buyQuantity = buyQuantity;
        promotion.freeQuantity = freeQuantity;
        promotion.priority =
          dto.priority !== undefined
            ? dto.priority
            : promotion.priority;
        promotion.updatedBy = actorUserId;

        const saved = await promotionRepository.save(promotion);

        if (type === PromotionType.GROUP) {
          if (dto.groupTiers !== undefined) {
            await this.saveGroupTiers(manager, id, groupTiers);
          }
        } else {
          await this.saveGroupTiers(manager, id, []);
        }

        if (dto.eligibility !== undefined) {
          await this.saveEligibility(manager, id, dto.eligibility);
        }

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'PROMOTION_UPDATED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: id,
            description: 'Promotion updated.',
            oldValues,
            newValues: this.snapshotPromotion(saved),
            ...requestInfo,
          },
          manager,
        );

        return this.loadPromotion(manager, id);
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Promotion code already exists.');
      }

      throw error;
    }
  }

  async activate(
    id: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<PromotionResponse> {
    return this.dataSource.transaction(async (manager) => {
      const promotionRepository = manager.getRepository(Promotion);

      const promotion = await promotionRepository.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!promotion) {
        throw new NotFoundException('Promotion not found.');
      }

      if (promotion.status === PromotionStatus.DISABLED) {
        throw new BadRequestException(
          'Disabled promotions cannot be activated.',
        );
      }

      if (promotion.status === PromotionStatus.ACTIVE) {
        throw new BadRequestException('Promotion is already active.');
      }

      const now = new Date();

      if (promotion.endAt.getTime() <= now.getTime()) {
        throw new BadRequestException(
          'Expired promotions cannot be activated.',
        );
      }

      const oldValues = this.snapshotPromotion(promotion);

      promotion.status =
        promotion.startAt.getTime() > now.getTime()
          ? PromotionStatus.SCHEDULED
          : PromotionStatus.ACTIVE;
      promotion.updatedBy = actorUserId;

      const saved = await promotionRepository.save(promotion);

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'PROMOTION_ACTIVATED',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: id,
          description: 'Promotion activated.',
          oldValues,
          newValues: this.snapshotPromotion(saved),
          ...requestInfo,
        },
        manager,
      );

      return this.loadPromotion(manager, id);
    });
  }

  async disable(
    id: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<PromotionResponse> {
    return this.dataSource.transaction(async (manager) => {
      const promotionRepository = manager.getRepository(Promotion);

      const promotion = await promotionRepository.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!promotion) {
        throw new NotFoundException('Promotion not found.');
      }

      if (promotion.status === PromotionStatus.DISABLED) {
        throw new BadRequestException(
          'Promotion is already disabled.',
        );
      }

      const oldValues = this.snapshotPromotion(promotion);

      promotion.status = PromotionStatus.DISABLED;
      promotion.updatedBy = actorUserId;

      const saved = await promotionRepository.save(promotion);

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'PROMOTION_DISABLED',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: id,
          description: 'Promotion disabled.',
          oldValues,
          newValues: this.snapshotPromotion(saved),
          ...requestInfo,
        },
        manager,
      );

      return this.loadPromotion(manager, id);
    });
  }
}
