import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';

import { Course } from './entities/course.entity.js';
import { CourseCategory } from './entities/course-category.entity.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import type { AuditRequestInfo } from '../../common/request-info.js';

import { CreateCourseDto } from './dto/create-course.dto.js';
import { UpdateCourseDto } from './dto/update-course.dto.js';
import { QueryCourseDto } from './dto/query-course.dto.js';
import { PublicCourseQueryDto, LearningMode } from './dto/public-course-query.dto.js';

import { CourseStatus } from './enums/course-status.enum.js';
import { CourseLevel } from './enums/course-level.enum.js';
import { CourseCurrency } from './enums/course-currency.enum.js';

/** PostgreSQL error code for a unique-constraint violation. */
const UNIQUE_VIOLATION = '23505';

const AUDIT_ENTITY_TYPE = 'COURSE';

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === UNIQUE_VIOLATION
  );
}

@Injectable()
export class CoursesService {
  constructor(
    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,

    @InjectRepository(CourseCategory)
    private readonly categoryRepository: Repository<CourseCategory>,

    private readonly dataSource: DataSource,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  /**
   * Audit snapshot. The full `description` and `learningObjectives` are left
   * out on purpose: they can be long and are not needed to explain a change.
   */
  private snapshotCourse(course: Course): Record<string, unknown> {
    return {
      courseCode: course.courseCode,
      categoryId: course.categoryId,
      title: course.title,
      slug: course.slug,
      shortDescription: course.shortDescription ?? null,
      level: course.level,
      durationHours: course.durationHours,
      price: course.price,
      currency: course.currency,
      thumbnailUrl: course.thumbnailUrl ?? null,
      status: course.status,
    };
  }

  /**
   * Requests the next value from a PostgreSQL sequence. Sequences are
   * concurrency-safe and never reuse a number, unlike `COUNT(*) + 1`.
   *
   * Course codes follow the A&A-AMS identification standard:
   * CATEGORY + YY + sequence (e.g., AI260001 = AI category, year 2026, seq 0001).
   * The batch-specific BB and LPP components are handled at the batch level.
   */
  private async generateCourseCode(
    manager: EntityManager,
    categoryCode: string,
  ): Promise<string> {
    const result: Array<{ sequence: string }> = await manager.query(
      `SELECT nextval('course_code_seq') AS sequence`,
    );

    const sequence = Number(result[0]?.sequence);

    if (!Number.isInteger(sequence) || sequence <= 0) {
      throw new Error('Failed to generate a course code.');
    }

    const year = new Date().getFullYear();
    const yy = String(year).slice(-2);

    return `${categoryCode}${yy}${String(sequence).padStart(4, '0')}`;
  }

  private generateSlug(title: string): string {
    return title
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  /**
   * Builds a slug from the title and appends `-2`, `-3`, ... until it is free.
   * The unique index on `slug` remains the final protection against a race
   * between two requests that pick the same suffix.
   *
   * Soft-deleted rows are included in the lookup: they still occupy the unique
   * index, so reusing their slug would fail with a constraint violation.
   */
  private async generateUniqueSlug(
    manager: EntityManager,
    title: string,
    excludeId?: string,
  ): Promise<string> {
    const baseSlug = this.generateSlug(title);

    if (!baseSlug) {
      throw new BadRequestException(
        'Course title must contain letters or numbers.',
      );
    }

    const courseRepository = manager.getRepository(Course);

    let slug = baseSlug;
    let suffix = 2;

    while (true) {
      const query = courseRepository
        .createQueryBuilder('course')
        .withDeleted()
        .where('course.slug = :slug', { slug });

      if (excludeId) {
        query.andWhere('course.id != :excludeId', { excludeId });
      }

      const existing = await query.getOne();

      if (!existing) {
        return slug;
      }

      slug = `${baseSlug}-${suffix}`;
      suffix++;
    }
  }

  private async findActiveCategory(
    manager: EntityManager,
    id: string,
  ): Promise<CourseCategory> {
    const category = await manager.getRepository(CourseCategory).findOne({
      where: { id, isActive: true },
    });

    if (!category) {
      throw new NotFoundException('Active course category not found.');
    }

    return category;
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
    dto: CreateCourseDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Course> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const courseRepository = manager.getRepository(Course);

        const category = await this.findActiveCategory(manager, dto.categoryId);

        const courseCode = await this.generateCourseCode(manager, category.code);
        const slug = await this.generateUniqueSlug(manager, dto.title);

        const course = courseRepository.create({
          courseCode,
          categoryId: dto.categoryId,
          title: dto.title,
          slug,
          shortDescription: dto.shortDescription ?? null,
          description: dto.description ?? null,
          learningObjectives: dto.learningObjectives ?? [],
          level: dto.level ?? CourseLevel.BEGINNER,
          durationHours: dto.durationHours,
          price: dto.price ?? '0.00',
          currency: dto.currency ?? CourseCurrency.USD,
          thumbnailUrl: dto.thumbnailUrl ?? null,
          status: CourseStatus.DRAFT,
          createdBy: actorUserId,
        });

        const savedCourse = await courseRepository.save(course);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'COURSE_CREATED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: savedCourse.id,
            description: 'Course created.',
            newValues: this.snapshotCourse(savedCourse),
            ...requestInfo,
          },
          manager,
        );

        return savedCourse;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'Course code or slug already exists.',
        );
      }

      throw error;
    }
  }

  async findAll(query: QueryCourseDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;

    const queryBuilder = this.courseRepository
      .createQueryBuilder('course')
      .leftJoinAndSelect('course.category', 'category')
      .orderBy('course.createdAt', 'DESC');

    const search = query.search?.trim();

    if (search) {
      queryBuilder.andWhere(
        `(
          course.courseCode ILIKE :search OR
          course.title ILIKE :search OR
          course.shortDescription ILIKE :search OR
          course.description ILIKE :search
        )`,
        { search: `%${search}%` },
      );
    }

    if (query.categoryId) {
      queryBuilder.andWhere('course.categoryId = :categoryId', {
        categoryId: query.categoryId,
      });
    }

    if (query.level) {
      queryBuilder.andWhere('course.level = :level', {
        level: query.level,
      });
    }

    if (query.status) {
      queryBuilder.andWhere('course.status = :status', {
        status: query.status,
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

  async findOne(id: string): Promise<Course> {
    const course = await this.courseRepository.findOne({
      where: { id },
      relations: { category: true },
    });

    if (!course) {
      throw new NotFoundException('Course not found.');
    }

    return course;
  }

  /**
   * Returns published, non-deleted courses for the public catalog.
   * Draft, archived, or soft-deleted records are never exposed.
   */
  async findPublic(query: PublicCourseQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;

    const queryBuilder = this.courseRepository
      .createQueryBuilder('course')
      .leftJoinAndSelect('course.category', 'category')
      // Select only columns that exist in the database. `learning_mode` is
      // mapped on the entity but the column is not present in every schema
      // revision, so it is intentionally excluded from the public list query.
      .select([
        'course.id',
        'course.courseCode',
        'course.categoryId',
        'course.title',
        'course.slug',
        'course.shortDescription',
        'course.level',
        'course.durationHours',
        'course.price',
        'course.currency',
        'course.thumbnailUrl',
        'course.status',
        'course.createdAt',
      ])
      .addSelect(['category.id', 'category.name', 'category.code'])
      .where('course.status = :status', { status: CourseStatus.PUBLISHED })
      .andWhere('course.deletedAt IS NULL');

    const search = query.search?.trim();

    if (search) {
      queryBuilder.andWhere(
        `(
          course.courseCode ILIKE :search OR
          course.title ILIKE :search OR
          course.shortDescription ILIKE :search OR
          course.description ILIKE :search
        )`,
        { search: `%${search}%` },
      );
    }

    if (query.categoryId) {
      queryBuilder.andWhere('course.categoryId = :categoryId', {
        categoryId: query.categoryId,
      });
    }

    if (query.level) {
      queryBuilder.andWhere('course.level = :level', {
        level: query.level,
      });
    }

    if (query.learningMode) {
      queryBuilder.andWhere('course.learningMode = :learningMode', {
        learningMode: query.learningMode,
      });
    }

    if (query.minPrice !== undefined) {
      queryBuilder.andWhere('course.price >= :minPrice', {
        minPrice: query.minPrice,
      });
    }

    if (query.maxPrice !== undefined) {
      queryBuilder.andWhere('course.price <= :maxPrice', {
        maxPrice: query.maxPrice,
      });
    }

    const sortField = query.sortBy ?? 'createdAt';
    const sortOrder = query.sortOrder ?? 'DESC';
    queryBuilder.orderBy(`course.${sortField}`, sortOrder);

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

  /**
   * Returns a published course by its slug for the public detail page.
   * Draft, archived, or soft-deleted records are never exposed.
   */
  async findPublicBySlug(slug: string): Promise<Course> {
    const course = await this.courseRepository
      .createQueryBuilder('course')
      .leftJoinAndSelect('course.category', 'category')
      .select([
        'course.id',
        'course.courseCode',
        'course.categoryId',
        'course.title',
        'course.slug',
        'course.shortDescription',
        'course.description',
        'course.level',
        'course.durationHours',
        'course.price',
        'course.currency',
        'course.thumbnailUrl',
        'course.status',
        'course.createdAt',
      ])
      .addSelect(['category.id', 'category.name', 'category.code'])
      .where('course.slug = :slug', { slug })
      .andWhere('course.status = :status', { status: CourseStatus.PUBLISHED })
      .getOne();

    if (!course) {
      throw new NotFoundException('Course not found.');
    }

    return course;
  }

  async update(
    id: string,
    dto: UpdateCourseDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Course> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const courseRepository = manager.getRepository(Course);

        const course = await courseRepository.findOne({
          where: { id },
        });

        if (!course) {
          throw new NotFoundException('Course not found.');
        }

        if (dto.categoryId) {
          await this.findActiveCategory(manager, dto.categoryId);
        }

        const oldValues = this.snapshotCourse(course);

        if (dto.title && dto.title !== course.title) {
          course.slug = await this.generateUniqueSlug(
            manager,
            dto.title,
            id,
          );
        }

        Object.assign(course, this.pickDefinedFields(dto));
        course.updatedBy = actorUserId;

        const savedCourse = await courseRepository.save(course);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'COURSE_UPDATED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: id,
            description: 'Course information updated.',
            oldValues,
            newValues: this.snapshotCourse(savedCourse),
            ...requestInfo,
          },
          manager,
        );

        return savedCourse;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'Course code or slug already exists.',
        );
      }

      throw error;
    }
  }

  async publish(
    id: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Course> {
    return this.dataSource.transaction(async (manager) => {
      const courseRepository = manager.getRepository(Course);

      const course = await courseRepository.findOne({
        where: { id },
      });

      if (!course) {
        throw new NotFoundException('Course not found.');
      }

      if (course.status === CourseStatus.ARCHIVED) {
        throw new BadRequestException(
          'Archived courses cannot be published.',
        );
      }

      if (
        !course.title ||
        !course.description ||
        !course.durationHours ||
        !course.categoryId
      ) {
        throw new BadRequestException(
          'Complete the required course information before publishing.',
        );
      }

      await this.findActiveCategory(manager, course.categoryId);

      const oldValues = this.snapshotCourse(course);

      course.status = CourseStatus.PUBLISHED;
      course.updatedBy = actorUserId;

      const savedCourse = await courseRepository.save(course);

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'COURSE_PUBLISHED',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: id,
          description: 'Course published.',
          oldValues,
          newValues: this.snapshotCourse(savedCourse),
          ...requestInfo,
        },
        manager,
      );

      return savedCourse;
    });
  }

  async archive(
    id: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Course> {
    return this.dataSource.transaction(async (manager) => {
      const courseRepository = manager.getRepository(Course);

      const course = await courseRepository.findOne({
        where: { id },
      });

      if (!course) {
        throw new NotFoundException('Course not found.');
      }

      const oldValues = this.snapshotCourse(course);

      course.status = CourseStatus.ARCHIVED;
      course.updatedBy = actorUserId;

      const savedCourse = await courseRepository.save(course);

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'COURSE_ARCHIVED',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: id,
          description: 'Course archived.',
          oldValues,
          newValues: this.snapshotCourse(savedCourse),
          ...requestInfo,
        },
        manager,
      );

      return savedCourse;
    });
  }

  async remove(
    id: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const courseRepository = manager.getRepository(Course);

      const course = await courseRepository.findOne({
        where: { id },
      });

      if (!course) {
        throw new NotFoundException('Course not found.');
      }

      const oldValues = this.snapshotCourse(course);

      course.updatedBy = actorUserId;

      // `softRemove` only updates the delete-date column, so persist the
      // responsible staff member first.
      await courseRepository.save(course);
      await courseRepository.softRemove(course);

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'COURSE_DELETED',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: id,
          description: 'Course soft-deleted.',
          oldValues,
          ...requestInfo,
        },
        manager,
      );
    });
  }
}
