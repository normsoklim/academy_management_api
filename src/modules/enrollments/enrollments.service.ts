import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';

import { Enrollment } from './entities/enrollment.entity.js';
import { EnrollmentStatusHistory } from './entities/enrollment-status-history.entity.js';
import { Student } from '../students/entities/student.entity.js';
import { Batch } from '../batches/entities/batch.entity.js';
import { BatchTrainer } from '../batches/entities/batch-trainer.entity.js';
import { Course } from '../courses/entities/course.entity.js';
import { EnrollmentStatus } from './enums/enrollment-status.enum.js';
import { BatchStatus } from '../batches/enums/batch-status.enum.js';
import { StudentStatus } from '../students/enums/student-status.enum.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { DataScopeService } from '../permissions/data-scope.service.js';
import { DataScope } from '../permissions/enums/data-scope.enum.js';
import type { AuditRequestInfo } from '../../common/request-info.js';
import { getAcademyToday } from '../batches/utils/academy-date.util.js';

import { CreateEnrollmentDto } from './dto/create-enrollment.dto.js';
import { UpdateEnrollmentDto } from './dto/update-enrollment.dto.js';
import { QueryEnrollmentDto } from './dto/query-enrollment.dto.js';

/** PostgreSQL error code for a unique-constraint violation. */
const UNIQUE_VIOLATION = '23505';

const AUDIT_ENTITY_TYPE = 'ENROLLMENT';

/** Statuses that reserve a seat in a batch. */
const RESERVED_ENROLLMENT_STATUSES = [
  EnrollmentStatus.PENDING,
  EnrollmentStatus.CONFIRMED,
  EnrollmentStatus.ACTIVE,
];

/** Statuses that no longer reserve a seat (cancelled, completed). */
const CLOSED_ENROLLMENT_STATUSES = [
  EnrollmentStatus.CANCELLED,
  EnrollmentStatus.COMPLETED,
];

const TRANSITIONS: Record<EnrollmentStatus, EnrollmentStatus[]> = {
  [EnrollmentStatus.PENDING]: [
    EnrollmentStatus.CONFIRMED,
    EnrollmentStatus.CANCELLED,
  ],
  [EnrollmentStatus.CONFIRMED]: [
    EnrollmentStatus.ACTIVE,
    EnrollmentStatus.CANCELLED,
  ],
  [EnrollmentStatus.ACTIVE]: [
    EnrollmentStatus.COMPLETED,
    EnrollmentStatus.CANCELLED,
  ],
  [EnrollmentStatus.COMPLETED]: [],
  [EnrollmentStatus.CANCELLED]: [],
};

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === UNIQUE_VIOLATION
  );
}

@Injectable()
export class EnrollmentsService {
  constructor(
    @InjectRepository(Enrollment)
    private readonly enrollmentRepository: Repository<Enrollment>,

    @InjectRepository(Student)
    private readonly studentRepository: Repository<Student>,

    @InjectRepository(Batch)
    private readonly batchRepository: Repository<Batch>,

    @InjectRepository(BatchTrainer)
    private readonly batchTrainerRepository: Repository<BatchTrainer>,

    @InjectRepository(EnrollmentStatusHistory)
    private readonly historyRepository: Repository<EnrollmentStatusHistory>,

    private readonly dataSource: DataSource,
    private readonly auditLogsService: AuditLogsService,
    private readonly dataScopeService: DataScopeService,
  ) {}

  /**
   * Requests the next value from the PostgreSQL sequence. Sequences are
   * concurrency-safe and never reuse a number, unlike `COUNT(*) + 1`.
   */
  private async generateEnrollmentNumber(
    manager: EntityManager,
  ): Promise<string> {
    const result: Array<{ sequence: string }> = await manager.query(
      `SELECT nextval('enrollment_number_seq') AS sequence`,
    );

    const sequence = Number(result[0]?.sequence);

    if (!Number.isInteger(sequence) || sequence <= 0) {
      throw new Error('Failed to generate an enrollment number.');
    }

    // The year is the academy year of registration, not the server's UTC year.
    const year = getAcademyToday().slice(0, 4);

    return `ENR-${year}-${String(sequence).padStart(6, '0')}`;
  }

  /**
   * Convert a decimal monetary value into integer cents.
   * This avoids floating-point calculations for discounts.
   */
  private toCents(value: string): bigint {
    const [whole, fraction = ''] = value.split('.');
    return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
  }

  private fromCents(value: bigint): string {
    const whole = value / 100n;
    const fraction = String(value % 100n).padStart(2, '0');

    return `${whole}.${fraction}`;
  }

  /**
   * The batch price wins when set; otherwise the course price is used. The
   * currency always comes from the same source as the price.
   */
  private getAvailablePrice(batch: Batch): {
    price: string;
    currency: string;
  } {
    if (batch.price !== null) {
      return {
        price: batch.price,
        currency: batch.currency,
      };
    }

    return {
      price: batch.course.price,
      currency: batch.course.currency,
    };
  }

  private snapshotEnrollment(
    enrollment: Enrollment,
  ): Record<string, unknown> {
    return {
      enrollmentNumber: enrollment.enrollmentNumber,
      studentId: enrollment.studentId,
      batchId: enrollment.batchId,
      status: enrollment.status,
      basePrice: enrollment.basePrice,
      discountAmount: enrollment.discountAmount,
      finalPrice: enrollment.finalPrice,
      currency: enrollment.currency,
    };
  }

  private async assertListScope(
    actorUserId: string,
    permissionCode: string,
  ): Promise<DataScope> {
    return this.dataScopeService.requireScope(
      actorUserId,
      permissionCode,
    );
  }

  /**
   * Enforces the caller's data scope on a single enrollment:
   * ALL sees everything, OWN sees only enrollments of the caller's own student
   * profile, ASSIGNED sees only enrollments in batches the caller is assigned
   * to as a trainer.
   */
  private async assertRecordScope(
    actorUserId: string,
    permissionCode: string,
    enrollment: Enrollment,
  ): Promise<void> {
    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      permissionCode,
    );

    if (scope === DataScope.ALL) {
      return;
    }

    if (scope === DataScope.OWN) {
      if (enrollment.student.userId === actorUserId) {
        return;
      }

      throw new ForbiddenException(
        'You do not have access to this enrollment.',
      );
    }

    if (scope === DataScope.ASSIGNED) {
      const assignment = await this.batchTrainerRepository.findOne({
        where: {
          batchId: enrollment.batchId,
          trainer: { user: { id: actorUserId } },
        },
      });

      if (assignment) {
        return;
      }

      throw new ForbiddenException(
        'You do not have access to this enrollment.',
      );
    }

    throw new ForbiddenException(
      'You do not have access to this enrollment.',
    );
  }

  /**
   * Batch IDs the caller is assigned to as a trainer, used to narrow the list
   * query for the ASSIGNED data scope.
   */
  private async getAssignedBatchIds(
    actorUserId: string,
  ): Promise<string[]> {
    const rows = await this.batchTrainerRepository
      .createQueryBuilder('batchTrainer')
      .innerJoin('batchTrainer.trainer', 'trainer')
      .innerJoin('trainer.user', 'user')
      .select('batchTrainer.batchId', 'batchId')
      .where('user.id = :actorUserId', { actorUserId })
      .getRawMany<{ batchId: string }>();

    return rows.map((row) => row.batchId);
  }

  async create(
    dto: CreateEnrollmentDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Enrollment> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const batchRepo = manager.getRepository(Batch);
        const studentRepo = manager.getRepository(Student);
        const enrollmentRepo = manager.getRepository(Enrollment);
        const historyRepo = manager.getRepository(EnrollmentStatusHistory);

        // Lock the batch row to prevent concurrent capacity overbooking: two
        // staff members registering students at the same time cannot both
        // pass the COUNT() check before either INSERT commits.
        //
        // The batch is locked WITHOUT the `course` relation on purpose. TypeORM
        // would otherwise emit `FOR UPDATE` on the LEFT JOINed (nullable)
        // `course` side, which PostgreSQL rejects with
        // "FOR UPDATE cannot be applied to the nullable side of an outer join".
        // The course is read-only, so it is loaded separately after the batch
        // row lock is acquired.
        const batch = await batchRepo.findOne({
          where: { id: dto.batchId },
          lock: { mode: 'pessimistic_write' },
        });

        if (!batch) {
          throw new NotFoundException('Batch not found.');
        }

        const course = await manager.getRepository(Course).findOne({
          where: { id: batch.courseId },
        });

        if (!course) {
          throw new NotFoundException('Course not found.');
        }

        batch.course = course;

        const student = await studentRepo.findOne({
          where: { id: dto.studentId },
        });

        if (!student) {
          throw new NotFoundException('Student not found.');
        }

        if (student.deletedAt) {
          throw new BadRequestException(
            'Cannot enroll a deleted student.',
          );
        }

        if (student.status !== StudentStatus.ACTIVE) {
          throw new BadRequestException(
            'Only active students can be enrolled.',
          );
        }

        if (
          batch.status !== BatchStatus.UPCOMING &&
          batch.status !== BatchStatus.ONGOING
        ) {
          throw new BadRequestException(
            'This batch is not accepting enrollments.',
          );
        }

        // Compare against the academy calendar date, not the server's UTC date.
        const today = getAcademyToday();

        if (
          today < batch.enrollmentStartDate ||
          today > batch.enrollmentEndDate
        ) {
          throw new BadRequestException(
            'The enrollment period for this batch is closed.',
          );
        }

        // Pending, confirmed, and active enrollments reserve a seat.
        const reservedCount = await enrollmentRepo.count({
          where: {
            batchId: batch.id,
            status: In(RESERVED_ENROLLMENT_STATUSES),
          },
        });

        if (reservedCount >= batch.capacity) {
          throw new ConflictException(
            'This batch has reached its maximum capacity.',
          );
        }

        const existingEnrollment = await enrollmentRepo.findOne({
          where: {
            studentId: student.id,
            batchId: batch.id,
            status: In(RESERVED_ENROLLMENT_STATUSES),
          },
        });

        if (existingEnrollment) {
          throw new ConflictException(
            'This student already has an active enrollment in this batch.',
          );
        }

        const { price, currency } = this.getAvailablePrice(batch);
        const baseCents = this.toCents(price);
        const discountCents = this.toCents(
          dto.discountAmount ?? '0.00',
        );

        if (discountCents > baseCents) {
          throw new BadRequestException(
            'Discount cannot be greater than the enrollment price.',
          );
        }

        const finalCents = baseCents - discountCents;

        const enrollmentNumber =
          await this.generateEnrollmentNumber(manager);

        const enrollment = enrollmentRepo.create({
          enrollmentNumber,
          studentId: student.id,
          batchId: batch.id,
          status: EnrollmentStatus.PENDING,
          basePrice: this.fromCents(baseCents),
          discountAmount: this.fromCents(discountCents),
          finalPrice: this.fromCents(finalCents),
          currency,
          notes: dto.notes ?? null,
          createdBy: actorUserId,
        });

        const saved = await enrollmentRepo.save(enrollment);

        await historyRepo.save(
          historyRepo.create({
            enrollmentId: saved.id,
            oldStatus: null,
            newStatus: EnrollmentStatus.PENDING,
            changedBy: actorUserId,
            reason: 'Enrollment created.',
          }),
        );

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'enrollment.created',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: saved.id,
            description: 'Student enrolled in a batch.',
            newValues: this.snapshotEnrollment(saved),
            metadata: { batchId: batch.id, studentId: student.id },
            ...requestInfo,
          },
          manager,
        );

        return saved;
      });
    } catch (error) {
      // The partial unique index is the final authority against concurrent
      // duplicate enrollments; translate the raw database error for the client.
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'This student already has an active enrollment in this batch.',
        );
      }

      throw error;
    }
  }

  async findAll(
    query: QueryEnrollmentDto,
    actorUserId: string,
  ): Promise<{
    data: Enrollment[];
    pagination: {
      page: number;
      limit: number;
      total: number;
      totalPages: number;
    };
  }> {
    const scope = await this.assertListScope(
      actorUserId,
      'enrollments.read',
    );

    const page = query.page ?? 1;
    const limit = query.limit ?? 10;

    const qb = this.enrollmentRepository
      .createQueryBuilder('enrollment')
      .leftJoinAndSelect('enrollment.student', 'student')
      .leftJoinAndSelect('enrollment.batch', 'batch')
      .leftJoinAndSelect('batch.course', 'course')
      .where('enrollment.deletedAt IS NULL');

    if (scope === DataScope.OWN) {
      qb.andWhere('student.userId = :actorUserId', { actorUserId });
    } else if (scope === DataScope.ASSIGNED) {
      const assignedBatchIds = await this.getAssignedBatchIds(actorUserId);

      if (assignedBatchIds.length === 0) {
        return {
          data: [],
          pagination: {
            page,
            limit,
            total: 0,
            totalPages: 0,
          },
        };
      }

      qb.andWhere('enrollment.batchId IN (:...assignedBatchIds)', {
        assignedBatchIds,
      });
    }

    if (query.search) {
      qb.andWhere(
        `(
          enrollment.enrollmentNumber ILIKE :search
          OR student.firstName ILIKE :search
          OR student.lastName ILIKE :search
          OR student.email ILIKE :search
        )`,
        { search: `%${query.search.trim()}%` },
      );
    }

    if (query.studentId) {
      qb.andWhere('enrollment.studentId = :studentId', {
        studentId: query.studentId,
      });
    }

    if (query.batchId) {
      qb.andWhere('enrollment.batchId = :batchId', {
        batchId: query.batchId,
      });
    }

    if (query.status) {
      qb.andWhere('enrollment.status = :status', {
        status: query.status,
      });
    }

    if (query.enrolledFrom) {
      qb.andWhere('enrollment.enrolledAt >= :enrolledFrom', {
        enrolledFrom: query.enrolledFrom,
      });
    }

    if (query.enrolledTo) {
      qb.andWhere(
        `enrollment.enrolledAt < (:enrolledTo::date + INTERVAL '1 day')`,
        { enrolledTo: query.enrolledTo },
      );
    }

    const [data, total] = await qb
      .orderBy('enrollment.enrolledAt', 'DESC')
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

  async findOne(
    id: string,
    actorUserId: string,
  ): Promise<Enrollment> {
    const enrollment = await this.enrollmentRepository.findOne({
      where: { id },
      relations: {
        student: true,
        batch: { course: true },
        statusHistory: true,
      },
    });

    if (!enrollment) {
      throw new NotFoundException('Enrollment not found.');
    }

    await this.assertRecordScope(
      actorUserId,
      'enrollments.read',
      enrollment,
    );

    return enrollment;
  }

  async update(
    id: string,
    dto: UpdateEnrollmentDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Enrollment> {
    const enrollment = await this.enrollmentRepository.findOne({
      where: { id },
      relations: { student: true },
    });

    if (!enrollment) {
      throw new NotFoundException('Enrollment not found.');
    }

    await this.assertRecordScope(
      actorUserId,
      'enrollments.update',
      enrollment,
    );

    if (
      enrollment.status === EnrollmentStatus.CANCELLED ||
      enrollment.status === EnrollmentStatus.COMPLETED
    ) {
      throw new BadRequestException(
        'Completed or cancelled enrollments cannot be edited.',
      );
    }

    const oldValues = this.snapshotEnrollment(enrollment);
    enrollment.notes = dto.notes ?? enrollment.notes;
    enrollment.updatedBy = actorUserId;

    const saved = await this.enrollmentRepository.save(enrollment);

    await this.auditLogsService.record(
      {
        actorUserId,
        action: 'enrollment.updated',
        entityType: AUDIT_ENTITY_TYPE,
        entityId: id,
        description: 'Enrollment notes updated.',
        oldValues,
        newValues: this.snapshotEnrollment(saved),
        ...requestInfo,
      },
    );

    return saved;
  }

  async changeStatus(
    id: string,
    newStatus: EnrollmentStatus,
    actorUserId: string,
    reason?: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Enrollment> {
    return this.dataSource.transaction(async (manager) => {
      const enrollmentRepo = manager.getRepository(Enrollment);
      const historyRepo = manager.getRepository(EnrollmentStatusHistory);

      // Lock the enrollment row without the `student` relation: TypeORM would
      // otherwise emit `FOR UPDATE` on the LEFT JOINed (nullable) `student`
      // side, which PostgreSQL rejects. The student is read-only, so it is
      // loaded separately after the row lock is acquired.
      const enrollment = await enrollmentRepo.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!enrollment) {
        throw new NotFoundException('Enrollment not found.');
      }

      const student = await manager.getRepository(Student).findOne({
        where: { id: enrollment.studentId },
      });

      if (!student) {
        throw new NotFoundException('Student not found.');
      }

      enrollment.student = student;

      await this.assertRecordScope(
        actorUserId,
        'enrollments.change_status',
        enrollment,
      );

      if (!TRANSITIONS[enrollment.status].includes(newStatus)) {
        throw new BadRequestException(
          `Cannot change enrollment from ${enrollment.status} to ${newStatus}.`,
        );
      }

      // Recheck batch availability when activating an enrollment.
      if (newStatus === EnrollmentStatus.ACTIVE) {
        const batch = await manager.getRepository(Batch).findOne({
          where: { id: enrollment.batchId },
          lock: { mode: 'pessimistic_write' },
        });

        if (!batch || batch.status !== BatchStatus.ONGOING) {
          throw new BadRequestException(
            'The batch must be ongoing before an enrollment can become active.',
          );
        }
      }

      const oldStatus = enrollment.status;
      enrollment.status = newStatus;
      enrollment.updatedBy = actorUserId;

      if (newStatus === EnrollmentStatus.CONFIRMED) {
        enrollment.confirmedAt = new Date();
      }

      if (newStatus === EnrollmentStatus.CANCELLED) {
        enrollment.cancelledAt = new Date();
      }

      const saved = await enrollmentRepo.save(enrollment);

      await historyRepo.save(
        historyRepo.create({
          enrollmentId: enrollment.id,
          oldStatus,
          newStatus,
          changedBy: actorUserId,
          reason: reason ?? null,
        }),
      );

      const action =
        newStatus === EnrollmentStatus.CONFIRMED
          ? 'enrollment.confirmed'
          : newStatus === EnrollmentStatus.ACTIVE
            ? 'enrollment.activated'
            : newStatus === EnrollmentStatus.COMPLETED
              ? 'enrollment.completed'
              : 'enrollment.cancelled';

      await this.auditLogsService.record(
        {
          actorUserId,
          action,
          entityType: AUDIT_ENTITY_TYPE,
          entityId: id,
          description: `Enrollment status changed from ${oldStatus} to ${newStatus}.`,
          oldValues: this.snapshotEnrollment({
            ...enrollment,
            status: oldStatus,
          }),
          newValues: this.snapshotEnrollment(saved),
          metadata: { reason: reason ?? null },
          ...requestInfo,
        },
        manager,
      );

      return saved;
    });
  }

  async remove(
    id: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<{ message: string }> {
    return this.dataSource.transaction(async (manager) => {
      const enrollment = await manager
        .getRepository(Enrollment)
        .findOne({
          where: { id },
          relations: { student: true },
        });

      if (!enrollment) {
        throw new NotFoundException('Enrollment not found.');
      }

      await this.assertRecordScope(
        actorUserId,
        'enrollments.delete',
        enrollment,
      );

      if (enrollment.status !== EnrollmentStatus.CANCELLED) {
        throw new BadRequestException(
          'Only cancelled enrollments can be soft-deleted.',
        );
      }

      const oldValues = this.snapshotEnrollment(enrollment);

      enrollment.updatedBy = actorUserId;

      // `softRemove` only updates the delete-date column, so persist the
      // responsible staff member first.
      await manager.getRepository(Enrollment).save(enrollment);
      await manager.getRepository(Enrollment).softRemove(enrollment);

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'enrollment.deleted',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: id,
          description: 'Enrollment soft-deleted.',
          oldValues,
          ...requestInfo,
        },
        manager,
      );

      return { message: 'Enrollment deleted successfully.' };
    });
  }
}