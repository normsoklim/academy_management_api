import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';

import { CourseCategory } from './entities/course-category.entity.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import type { AuditRequestInfo } from '../../common/request-info.js';

import { CreateCourseCategoryDto } from './dto/create-course-category.dto.js';
import { UpdateCourseCategoryDto } from './dto/update-course-category.dto.js';

/** PostgreSQL error code for a unique-constraint violation. */
const UNIQUE_VIOLATION = '23505';

const AUDIT_ENTITY_TYPE = 'COURSE_CATEGORY';

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === UNIQUE_VIOLATION
  );
}

@Injectable()
export class CourseCategoriesService {
  constructor(
    @InjectRepository(CourseCategory)
    private readonly categoryRepository: Repository<CourseCategory>,

    private readonly dataSource: DataSource,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  private snapshotCategory(
    category: CourseCategory,
  ): Record<string, unknown> {
    return {
      name: category.name,
      code: category.code,
      description: category.description ?? null,
      isActive: category.isActive,
    };
  }

  /**
   * Keeps only values the client actually sent. DTO instances expose every
   * declared field, so an unfiltered `Object.assign` would overwrite columns
   * with `undefined`.
   */
  private pickDefinedFields(dto: object): Record<string, unknown> {
    return Object.fromEntries(
      Object.entries(dto).filter(([, value]) => value !== undefined),
    );
  }

  async create(
    dto: CreateCourseCategoryDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<CourseCategory> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const categoryRepository = manager.getRepository(CourseCategory);

        const existing = await categoryRepository.findOne({
          where: [{ code: dto.code }, { name: dto.name }],
        });

        if (existing) {
          throw new ConflictException(
            'Category name or code already exists.',
          );
        }

        const category = categoryRepository.create({
          name: dto.name,
          code: dto.code,
          description: dto.description ?? null,
          isActive: true,
        });

        const savedCategory = await categoryRepository.save(category);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'COURSE_CATEGORY_CREATED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: savedCategory.id,
            description: 'Course category created.',
            newValues: this.snapshotCategory(savedCategory),
            ...requestInfo,
          },
          manager,
        );

        return savedCategory;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'Category name or code already exists.',
        );
      }

      throw error;
    }
  }

  async findAll(): Promise<CourseCategory[]> {
    return this.categoryRepository.find({
      order: { name: 'ASC' },
    });
  }

  async findOne(id: string): Promise<CourseCategory> {
    const category = await this.categoryRepository.findOne({
      where: { id },
    });

    if (!category) {
      throw new NotFoundException('Course category not found.');
    }

    return category;
  }

  async update(
    id: string,
    dto: UpdateCourseCategoryDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<CourseCategory> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const categoryRepository = manager.getRepository(CourseCategory);

        const category = await categoryRepository.findOne({
          where: { id },
        });

        if (!category) {
          throw new NotFoundException('Course category not found.');
        }

        const oldValues = this.snapshotCategory(category);

        Object.assign(category, this.pickDefinedFields(dto));

        const savedCategory = await categoryRepository.save(category);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'COURSE_CATEGORY_UPDATED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: id,
            description: 'Course category updated.',
            oldValues,
            newValues: this.snapshotCategory(savedCategory),
            ...requestInfo,
          },
          manager,
        );

        return savedCategory;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'Category name or code already exists.',
        );
      }

      throw error;
    }
  }
}
