import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';

import { EventCategory } from '../../entities/event-category.entity.js';
import { Event } from '../../entities/event.entity.js';
import { User } from '../../../users/entities/user.entity.js';
import { AuditLogsService } from '../../../audit-logs/audit-logs.service.js';
import type { AuditRequestInfo } from '../../../../common/request-info.js';

import { CreateEventCategoryDto } from '../dto/create-event-category.dto.js';
import { UpdateEventCategoryDto } from '../dto/update-event-category.dto.js';
import { QueryEventCategoryDto } from '../dto/query-event-category.dto.js';

const UNIQUE_VIOLATION = '23505';

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === UNIQUE_VIOLATION
  );
}

function generateSlug(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

@Injectable()
export class CategoriesService {
  constructor(
    @InjectRepository(EventCategory)
    private readonly categoryRepository: Repository<EventCategory>,
    @InjectRepository(Event)
    private readonly eventRepository: Repository<Event>,
    private readonly dataSource: DataSource,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  private snapshotCategory(category: EventCategory): Record<string, unknown> {
    return {
      name: category.name,
      slug: category.slug,
      description: category.description,
      isActive: category.isActive,
      displayOrder: category.displayOrder,
    };
  }

  private async generateUniqueSlug(
    manager: EntityManager,
    name: string,
    excludeId?: string,
  ): Promise<string> {
    const baseSlug = generateSlug(name);
    if (!baseSlug) {
      throw new BadRequestException(
        'Category name must contain letters or numbers.',
      );
    }

    let slug = baseSlug;
    let suffix = 2;

    while (true) {
      const query = manager
        .getRepository(EventCategory)
        .createQueryBuilder('category')
        .withDeleted()
        .where('category.slug = :slug', { slug });

      if (excludeId) {
        query.andWhere('category.id != :excludeId', { excludeId });
      }

      const existing = await query.getOne();
      if (!existing) {
        return slug;
      }

      slug = `${baseSlug}-${suffix}`;
      suffix++;
    }
  }

  async create(dto: CreateEventCategoryDto, createdBy: string, requestInfo: AuditRequestInfo) {
    return this.dataSource.transaction(async (manager: EntityManager) => {
      const name = (dto.name ?? '').trim();
      const description = dto.description ? (dto.description as string).trim() : null;

      const slug = dto.slug
        ? await this.generateUniqueSlug(manager, dto.slug.trim(), undefined)
        : await this.generateUniqueSlug(manager, name, undefined);

      const category = manager.create(EventCategory, {
        name,
        slug,
        description,
        isActive: dto.isActive ?? true,
        displayOrder: dto.displayOrder ?? 0,
        createdBy,
        updatedBy: createdBy,
      });

      try {
        const saved = await manager.save(EventCategory, category);

        await this.auditLogsService.record({
          actorUserId: createdBy,
          action: 'EVENT_CATEGORY_CREATED',
          entityType: 'EVENT_CATEGORY',
          entityId: saved.id,
          description: `Created event category "${saved.name}"`,
          newValues: this.snapshotCategory(saved),
          ...requestInfo,
        });

        return saved;
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new ConflictException(
            'A category with this name or slug already exists.',
          );
        }
        throw error;
      }
    });
  }

  async findAll(query: QueryEventCategoryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const skip = (page - 1) * limit;

    const qb = this.categoryRepository.createQueryBuilder('category');

    if (query.search) {
      qb.where('category.name ILIKE :search', { search: `%${query.search}%` });
    }

    if (query.isActive !== undefined) {
      qb.andWhere('category.is_active = :isActive', { isActive: query.isActive });
    }

    qb.orderBy('category.display_order', 'ASC')
      .addOrderBy('category.name', 'ASC')
      .skip(skip)
      .take(limit);

    const [items, total] = await qb.getManyAndCount();

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findOne(id: string) {
    const category = await this.categoryRepository.findOne({ where: { id } });

    if (!category) {
      throw new NotFoundException('Event category not found.');
    }

    return category;
  }

  async update(id: string, dto: UpdateEventCategoryDto, updatedBy: string, requestInfo: AuditRequestInfo) {
    return this.dataSource.transaction(async (manager: EntityManager) => {
      const category = await manager.findOne(EventCategory, { where: { id } });

      if (!category) {
        throw new NotFoundException('Event category not found.');
      }

      const oldValues = this.snapshotCategory(category);

      if (dto.name !== undefined) {
        category.name = dto.name.trim();
      }

      if (dto.description !== undefined) {
        category.description = dto.description ? dto.description.trim() : null;
      }

      if (dto.slug !== undefined) {
        category.slug = await this.generateUniqueSlug(
          manager,
          dto.slug.trim(),
          id,
        );
      }

      if (dto.isActive !== undefined) {
        category.isActive = dto.isActive;
      }

      if (dto.displayOrder !== undefined) {
        category.displayOrder = dto.displayOrder;
      }

      category.updatedBy = updatedBy;

      try {
        const saved = await manager.save(EventCategory, category);

        await this.auditLogsService.record({
          actorUserId: updatedBy,
          action: 'EVENT_CATEGORY_UPDATED',
          entityType: 'EVENT_CATEGORY',
          entityId: saved.id,
          description: `Updated event category "${saved.name}"`,
          oldValues,
          newValues: this.snapshotCategory(saved),
          ...requestInfo,
        });

        return saved;
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new ConflictException(
            'A category with this name or slug already exists.',
          );
        }
        throw error;
      }
    });
  }

  async activate(id: string, activatedBy: string, requestInfo: AuditRequestInfo) {
    return this.dataSource.transaction(async (manager: EntityManager) => {
      const category = await manager.findOne(EventCategory, { where: { id } });

      if (!category) {
        throw new NotFoundException('Event category not found.');
      }

      if (category.isActive) {
        throw new BadRequestException('Category is already active.');
      }

      const oldValues = this.snapshotCategory(category);

      category.isActive = true;
      category.updatedBy = activatedBy;

      const saved = await manager.save(EventCategory, category);

      await this.auditLogsService.record({
        actorUserId: activatedBy,
        action: 'EVENT_CATEGORY_ACTIVATED',
        entityType: 'EVENT_CATEGORY',
        entityId: saved.id,
        description: `Activated event category "${saved.name}"`,
        oldValues,
        newValues: this.snapshotCategory(saved),
        ...requestInfo,
      });

      return saved;
    });
  }

  async deactivate(id: string, deactivatedBy: string, requestInfo: AuditRequestInfo) {
    return this.dataSource.transaction(async (manager: EntityManager) => {
      const category = await manager.findOne(EventCategory, { where: { id } });

      if (!category) {
        throw new NotFoundException('Event category not found.');
      }

      if (!category.isActive) {
        throw new BadRequestException('Category is already inactive.');
      }

      const oldValues = this.snapshotCategory(category);

      category.isActive = false;
      category.updatedBy = deactivatedBy;

      const saved = await manager.save(EventCategory, category);

      await this.auditLogsService.record({
        actorUserId: deactivatedBy,
        action: 'EVENT_CATEGORY_DEACTIVATED',
        entityType: 'EVENT_CATEGORY',
        entityId: saved.id,
        description: `Deactivated event category "${saved.name}"`,
        oldValues,
        newValues: this.snapshotCategory(saved),
        ...requestInfo,
      });

      return saved;
    });
  }

  async remove(id: string, removedBy: string, requestInfo: AuditRequestInfo) {
    const category = await this.findOne(id);

    const hasEvents = await this.eventRepository
      .createQueryBuilder('event')
      .where('event.category_id = :id', { id })
      .andWhere('event.deleted_at IS NULL')
      .getCount();

    if (hasEvents > 0) {
      throw new BadRequestException('Cannot delete a category that still has events.');
    }

    const oldValues = this.snapshotCategory(category);

    await this.categoryRepository.softRemove(category);

    await this.auditLogsService.record({
      actorUserId: removedBy,
      action: 'EVENT_CATEGORY_DELETED',
      entityType: 'EVENT_CATEGORY',
      entityId: category.id,
      description: `Deleted event category "${category.name}"`,
      oldValues,
      ...requestInfo,
    });
  }
}
