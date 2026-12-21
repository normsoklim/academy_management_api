import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  Repository,
  SelectQueryBuilder,
} from 'typeorm';

import { Batch } from './entities/batch.entity.js';
import { BatchStatusHistory } from './entities/batch-status-history.entity.js';
import { BatchTrainer } from './entities/batch-trainer.entity.js';
import { Course } from '../courses/entities/course.entity.js';
import { CourseStatus } from '../courses/enums/course-status.enum.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { DataScopeService } from '../permissions/data-scope.service.js';
import { DataScope } from '../permissions/enums/data-scope.enum.js';
import type { AuditRequestInfo } from '../../common/request-info.js';

import { CreateBatchDto } from './dto/create-batch.dto.js';
import { UpdateBatchDto } from './dto/update-batch.dto.js';
import { QueryBatchDto } from './dto/query-batch.dto.js';
import { BatchStatus } from './enums/batch-status.enum.js';
import {
  getAcademyToday,
  isDateRangeInclusiveValid,
  isDateRangeValid,
} from './utils/academy-date.util.js';
import { EnrollmentStatus } from '../enrollments/enums/enrollment-status.enum.js';

/** PostgreSQL error code for a unique-constraint violation. */
const UNIQUE_VIOLATION = '23505';

const AUDIT_ENTITY_TYPE = 'BATCH';

/**
 * Exists-subquery used to restrict a trainer to the batches they are assigned
 * to. Applied in the SQL query so data scoping is not enforced only in the
 * application layer.
 */
const ASSIGNED_BATCHES_EXISTS = `
  EXISTS (
    SELECT 1
    FROM batch_trainers bt
    INNER JOIN trainers t ON t.id = bt.trainer_id
    WHERE bt.batch_id = batch.id
      AND t.user_id = :actorUserId
  )
`;

/** Child tables that must stay empty before a batch can be soft-deleted. */
const HISTORICAL_CHILD_TABLES = ['enrollments', 'attendances'] as const;

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === UNIQUE_VIOLATION
  );
}

const ALLOWED_TRANSITIONS: Record<BatchStatus, BatchStatus[]> = {
  [BatchStatus.DRAFT]: [BatchStatus.UPCOMING, BatchStatus.CANCELLED],
  [BatchStatus.UPCOMING]: [BatchStatus.ONGOING, BatchStatus.CANCELLED],
  [BatchStatus.ONGOING]: [BatchStatus.COMPLETED, BatchStatus.CANCELLED],
  [BatchStatus.COMPLETED]: [],
  [BatchStatus.CANCELLED]: [],
};

@Injectable()
export class BatchesService {
  constructor(
    @InjectRepository(Batch)
    private readonly batchRepository: Repository<Batch>,

    @InjectRepository(BatchTrainer)
    private readonly batchTrainerRepository: Repository<BatchTrainer>,

    private readonly dataSource: DataSource,
    private readonly auditLogsService: AuditLogsService,
    private readonly dataScopeService: DataScopeService,
  ) {}

  /**
   * Audit snapshot. Free-text fields are included because a batch description
   * is part of its operational identity, but no sensitive data is stored here.
   */
  private snapshotBatch(batch: Batch): Record<string, unknown> {
    return {
      batchCode: batch.batchCode,
      courseId: batch.courseId,
      name: batch.name,
      description: batch.description ?? null,
      startDate: batch.startDate,
      endDate: batch.endDate,
      enrollmentStartDate: batch.enrollmentStartDate,
      enrollmentEndDate: batch.enrollmentEndDate,
      capacity: batch.capacity,
      price: batch.price ?? null,
      currency: batch.currency,
      status: batch.status,
    };
  }

  /**
   * Requests the next value from the `batch_code_seq` PostgreSQL sequence.
   * Sequences are concurrency-safe and never reuse a number, unlike
   * `COUNT(*) + 1`.
   */
  private async generateBatchCode(manager: EntityManager): Promise<string> {
    const result: Array<{ sequence: string }> = await manager.query(
      `SELECT nextval('batch_code_seq') AS sequence`,
    );

    const sequence = Number(result[0]?.sequence);

    if (!Number.isInteger(sequence) || sequence <= 0) {
      throw new Error('Failed to generate a batch code.');
    }

    const year = new Date().getFullYear();

    return `BAT-${year}-${String(sequence).padStart(6, '0')}`;
  }

  /**
   * Keeps only values the client actually sent. DTO instances expose every
   * declared field, so an unfiltered `Object.assign` would overwrite columns
   * with `undefined`. `null` is kept so optional fields can be cleared.
   */
  private pickDefinedFields(dto: object): Record<string, unknown> {
    return Object.fromEntries(
      Object.entries(dto).filter(([, value]) => value !== undefined),
    );
  }

  private validateDates(dto: {
    startDate?: string;
    endDate?: string;
    enrollmentStartDate?: string;
    enrollmentEndDate?: string;
  }): void {
    if (dto.startDate && dto.endDate) {
      if (!isDateRangeValid(dto.startDate, dto.endDate)) {
        throw new BadRequestException(
          'The batch end date must be after the start date.',
        );
      }
    }

    if (dto.enrollmentStartDate && dto.enrollmentEndDate) {
      if (!isDateRangeInclusiveValid(dto.enrollmentStartDate, dto.enrollmentEndDate)) {
        throw new BadRequestException(
          'Enrollment start date must not be after enrollment end date.',
        );
      }
    }

    if (dto.enrollmentEndDate && dto.startDate) {
      if (!isDateRangeInclusiveValid(dto.enrollmentEndDate, dto.startDate)) {
        throw new BadRequestException(
          'Enrollment must close no later than the batch start date.',
        );
      }
    }
  }

  private async findPublishedCourse(
    manager: EntityManager,
    courseId: string,
  ): Promise<Course> {
    const course = await manager.getRepository(Course).findOne({
      where: { id: courseId, status: CourseStatus.PUBLISHED },
    });

    if (!course) {
      throw new BadRequestException(
        'The selected course does not exist or is not published.',
      );
    }

    return course;
  }

  private assertEditable(batch: Batch): void {
    if (
      batch.status === BatchStatus.COMPLETED ||
      batch.status === BatchStatus.CANCELLED
    ) {
      throw new BadRequestException(
        'Completed or cancelled batches cannot be edited.',
      );
    }
  }

  private async assertBatchAccess(
    batch: Batch,
    actorUserId: string,
    permissionCode: string,
  ): Promise<void> {
    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      permissionCode,
    );

    if (scope === DataScope.ALL) {
      return;
    }

    if (scope === DataScope.OWN) {
      if (batch.createdBy === actorUserId) {
        return;
      }

      throw new ForbiddenException('You do not have access to this batch.');
    }

    const assigned = await this.batchTrainerRepository.findOne({
      where: {
        batchId: batch.id,
        trainer: { user: { id: actorUserId } },
      },
    });

    if (!assigned) {
      throw new ForbiddenException('You do not have access to this batch.');
    }
  }

  private async applyListScope(
    queryBuilder: SelectQueryBuilder<Batch>,
    actorUserId: string,
    permissionCode: string,
  ): Promise<void> {
    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      permissionCode,
    );

    if (scope === DataScope.ALL) {
      return;
    }

    if (scope === DataScope.ASSIGNED) {
      queryBuilder.andWhere(ASSIGNED_BATCHES_EXISTS, { actorUserId });
      return;
    }

    // OWN: batches created by the actor. Enrollment-based visibility is added
    // with the Enrollment module (Step 9.5), when a student's batches are
    // resolved through their enrollments.
    queryBuilder.andWhere('batch.createdBy = :actorUserId', { actorUserId });
  }

  /**
   * Rejects deletion when historical child records exist. The check is
   * schema-aware so it starts working as soon as the Enrollment/Attendance
   * modules create their tables, without a hard dependency on those entities.
   */
  private async assertNoHistoricalRecords(
    manager: EntityManager,
    batchId: string,
  ): Promise<void> {
    for (const table of HISTORICAL_CHILD_TABLES) {
      const [exists] = await manager.query(
        `SELECT to_regclass($1) AS table_name`,
        [`public.${table}`],
      );

      if (!exists?.table_name) {
        continue;
      }

      const [result] = await manager.query(
        `SELECT COUNT(*)::int AS count FROM ${table} WHERE batch_id = $1`,
        [batchId],
      );

      if ((result?.count ?? 0) > 0) {
        throw new ConflictException(
          `Batch has ${table} records and cannot be deleted.`,
        );
      }
    }
  }

  async create(
    dto: CreateBatchDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Batch> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const course = await this.findPublishedCourse(manager, dto.courseId);

        const batchCode = await this.generateBatchCode(manager);
        const batchRepository = manager.getRepository(Batch);

        const batch = batchRepository.create({
          batchCode,
          courseId: course.id,
          name: dto.name,
          description: dto.description ?? null,
          startDate: dto.startDate,
          endDate: dto.endDate,
          enrollmentStartDate: dto.enrollmentStartDate,
          enrollmentEndDate: dto.enrollmentEndDate,
          capacity: dto.capacity,
          price: dto.price ?? null,
          currency: dto.currency ?? course.currency,
          status: BatchStatus.DRAFT,
          createdBy: actorUserId,
        });

        const savedBatch = await batchRepository.save(batch);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'BATCH_CREATED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: savedBatch.id,
            description: 'Batch created.',
            newValues: this.snapshotBatch(savedBatch),
            ...requestInfo,
          },
          manager,
        );

        return savedBatch;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Batch code already exists.');
      }

      throw error;
    }
  }

  async findAll(query: QueryBatchDto, actorUserId: string) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;

    const queryBuilder = this.batchRepository
      .createQueryBuilder('batch')
      .leftJoinAndSelect('batch.course', 'course')
      .leftJoinAndSelect('batch.trainers', 'batchTrainer')
      .leftJoinAndSelect('batchTrainer.trainer', 'trainer')
      .where('batch.deletedAt IS NULL');

    await this.applyListScope(queryBuilder, actorUserId, 'batches.read');

    const search = query.search?.trim();

    if (search) {
      queryBuilder.andWhere(
        `(
          batch.batchCode ILIKE :search
          OR batch.name ILIKE :search
          OR course.title ILIKE :search
        )`,
        { search: `%${search}%` },
      );
    }

    if (query.courseId) {
      queryBuilder.andWhere('batch.courseId = :courseId', {
        courseId: query.courseId,
      });
    }

    if (query.status) {
      queryBuilder.andWhere('batch.status = :status', {
        status: query.status,
      });
    }

    if (query.startDateFrom) {
      queryBuilder.andWhere('batch.startDate >= :startDateFrom', {
        startDateFrom: query.startDateFrom,
      });
    }

    if (query.startDateTo) {
      queryBuilder.andWhere('batch.startDate <= :startDateTo', {
        startDateTo: query.startDateTo,
      });
    }

    const [data, total] = await queryBuilder
      .orderBy('batch.startDate', 'DESC')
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

  async findOne(id: string, actorUserId: string): Promise<Batch> {
    const batch = await this.batchRepository.findOne({
      where: { id },
      relations: {
        course: true,
        trainers: { trainer: true },
        schedules: true,
        statusHistory: true,
      },
    });

    if (!batch) {
      throw new NotFoundException('Batch not found.');
    }

    await this.assertBatchAccess(batch, actorUserId, 'batches.read');

    return batch;
  }

  /**
   * Returns publicly available batches for a course identified by slug.
   * Only batches belonging to published courses, with status UPCOMING or
   * ONGOING, within the enrollment window, publicly available, and not
   * soft-deleted are returned. Remaining seats are computed from confirmed
   * and qualifying pending enrollments.
   */
  async findPublicByCourseSlug(
    courseSlug: string,
    pagination?: { page?: number; limit?: number },
  ) {
    const today = getAcademyToday();
    const page = pagination?.page ?? 1;
    const limit = pagination?.limit ?? 10;

    const queryBuilder = this.batchRepository
      .createQueryBuilder('batch')
      .leftJoinAndSelect('batch.course', 'course')
      .leftJoinAndSelect('batch.schedules', 'schedules')
      // Select only columns that exist in the database. `course.learning_mode`
      // is mapped on the entity but the column is not present in every schema
      // revision, so it is intentionally excluded from the public batch query.
      .select([
        'batch.id',
        'batch.batchCode',
        'batch.courseId',
        'batch.name',
        'batch.description',
        'batch.startDate',
        'batch.endDate',
        'batch.enrollmentStartDate',
        'batch.enrollmentEndDate',
        'batch.capacity',
        'batch.price',
        'batch.currency',
        'batch.status',
        'batch.isPubliclyAvailable',
        'batch.createdBy',
        'batch.updatedBy',
        'batch.createdAt',
        'batch.updatedAt',
        'batch.deletedAt',
      ])
      .addSelect([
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
      .addSelect([
        'schedules.id',
        'schedules.batchId',
        'schedules.day',
        'schedules.startTime',
        'schedules.endTime',
        'schedules.roomName',
        'schedules.locationNote',
        'schedules.isActive',
        'schedules.createdAt',
      ])
      .where('batch.deletedAt IS NULL')
      .andWhere('course.deletedAt IS NULL')
      .andWhere('course.status = :courseStatus', {
        courseStatus: CourseStatus.PUBLISHED,
      })
      .andWhere('course.slug = :courseSlug', { courseSlug })
      .andWhere('batch.isPubliclyAvailable = :available', { available: true })
      .andWhere(
        'batch.status IN (:...statuses)',
        { statuses: [BatchStatus.UPCOMING, BatchStatus.ONGOING] },
      )
      .andWhere('batch.enrollmentStartDate <= :today', { today })
      .andWhere('batch.enrollmentEndDate >= :today', { today })
      .orderBy('batch.startDate', 'ASC')
      .skip((page - 1) * limit)
      .take(limit);

    const [batches, total] = await queryBuilder.getManyAndCount();

    // Compute remaining seats for each batch
    const batchIds = batches.map((b) => b.id);
    const reservedCounts: Record<string, number> = {};

    if (batchIds.length > 0) {
      const counts = await this.batchRepository.manager.query(
        `SELECT batch_id, COUNT(*)::int AS count
         FROM enrollments
         WHERE batch_id = ANY($1)
           AND status = ANY($2)
           AND deleted_at IS NULL
         GROUP BY batch_id`,
        [batchIds, [EnrollmentStatus.PENDING, EnrollmentStatus.CONFIRMED, EnrollmentStatus.ACTIVE]],
      );

      for (const row of counts) {
        reservedCounts[row.batch_id] = Number(row.count);
      }
    }

    return {
      items: batches.map((batch) => ({
        id: batch.id,
        batchCode: batch.batchCode,
        name: batch.name,
        description: batch.description ?? null,
        startDate: batch.startDate,
        endDate: batch.endDate,
        enrollmentStartDate: batch.enrollmentStartDate,
        enrollmentEndDate: batch.enrollmentEndDate,
        capacity: batch.capacity,
        price: batch.price ?? null,
        currency: batch.currency,
        status: batch.status,
        remainingSeats: batch.capacity - (reservedCounts[batch.id] ?? 0),
        schedules: (batch.schedules ?? []).map((s) => ({
          id: s.id,
          day: s.day,
          startTime: s.startTime,
          endTime: s.endTime,
          roomName: s.roomName ?? null,
          locationNote: s.locationNote ?? null,
          isActive: s.isActive,
        })),
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async update(
    id: string,
    dto: UpdateBatchDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Batch> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const batchRepository = manager.getRepository(Batch);
        const batch = await batchRepository.findOne({ where: { id } });

        if (!batch) {
          throw new NotFoundException('Batch not found.');
        }

        await this.assertBatchAccess(batch, actorUserId, 'batches.update');
        this.assertEditable(batch);

        const oldValues = this.snapshotBatch(batch);
        const changes = this.pickDefinedFields(dto);

        if (
          changes.courseId &&
          changes.courseId !== batch.courseId
        ) {
          await this.findPublishedCourse(manager, changes.courseId as string);
        }

        this.validateDates({
          startDate: (changes.startDate ?? batch.startDate) as string,
          endDate: (changes.endDate ?? batch.endDate) as string,
          enrollmentStartDate: (changes.enrollmentStartDate ??
            batch.enrollmentStartDate) as string,
          enrollmentEndDate: (changes.enrollmentEndDate ??
            batch.enrollmentEndDate) as string,
        });

        Object.assign(batch, changes);
        batch.updatedBy = actorUserId;

        const savedBatch = await batchRepository.save(batch);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'BATCH_UPDATED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: id,
            description: 'Batch information updated.',
            oldValues,
            newValues: this.snapshotBatch(savedBatch),
            ...requestInfo,
          },
          manager,
        );

        return savedBatch;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('A unique batch value already exists.');
      }

      throw error;
    }
  }

  async changeStatus(
    id: string,
    newStatus: BatchStatus,
    actorUserId: string,
    reason?: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Batch> {
    return this.dataSource.transaction(async (manager) => {
      const batchRepository = manager.getRepository(Batch);
      const historyRepository = manager.getRepository(BatchStatusHistory);

      const batch = await batchRepository.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!batch) {
        throw new NotFoundException('Batch not found.');
      }

      await this.assertBatchAccess(batch, actorUserId, 'batches.change_status');

      if (batch.status === newStatus) {
        throw new BadRequestException('Batch already has this status.');
      }

      if (!ALLOWED_TRANSITIONS[batch.status].includes(newStatus)) {
        throw new BadRequestException(
          `Cannot change batch status from ${batch.status} to ${newStatus}.`,
        );
      }

      const today = getAcademyToday();

      if (newStatus === BatchStatus.UPCOMING && batch.startDate < today) {
        throw new BadRequestException(
          'A batch that has already started cannot become upcoming.',
        );
      }

      if (
        newStatus === BatchStatus.ONGOING &&
        (today < batch.startDate || today > batch.endDate)
      ) {
        throw new BadRequestException(
          'The current date must be within the batch dates to start it.',
        );
      }

      const oldStatus = batch.status;
      const oldValues = this.snapshotBatch(batch);

      batch.status = newStatus;
      batch.updatedBy = actorUserId;

      const savedBatch = await batchRepository.save(batch);

      await historyRepository.save(
        historyRepository.create({
          batchId: batch.id,
          oldStatus,
          newStatus,
          changedBy: actorUserId,
          reason: reason ?? null,
        }),
      );

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'BATCH_STATUS_CHANGED',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: id,
          description: `Batch status changed from ${oldStatus} to ${newStatus}.`,
          oldValues,
          newValues: this.snapshotBatch(savedBatch),
          metadata: { reason: reason ?? null },
          ...requestInfo,
        },
        manager,
      );

      return savedBatch;
    });
  }

  async remove(
    id: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<{ message: string }> {
    return this.dataSource.transaction(async (manager) => {
      const batchRepository = manager.getRepository(Batch);
      const batch = await batchRepository.findOne({ where: { id } });

      if (!batch) {
        throw new NotFoundException('Batch not found.');
      }

      await this.assertBatchAccess(batch, actorUserId, 'batches.delete');

      if (
        batch.status === BatchStatus.ONGOING ||
        batch.status === BatchStatus.UPCOMING
      ) {
        throw new BadRequestException(
          'Cancel or complete the batch before deleting it.',
        );
      }

      await this.assertNoHistoricalRecords(manager, batch.id);

      const oldValues = this.snapshotBatch(batch);

      batch.updatedBy = actorUserId;

      // `softRemove` only updates the delete-date column, so persist the
      // responsible staff member first.
      await batchRepository.save(batch);
      await batchRepository.softRemove(batch);

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'BATCH_DELETED',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: id,
          description: 'Batch soft-deleted.',
          oldValues,
          ...requestInfo,
        },
        manager,
      );

      return { message: 'Batch deleted successfully.' };
    });
  }
}