import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';

import { StudentLmsAccess } from '../entities/student-lms-access.entity.js';
import { Enrollment } from '../../enrollments/entities/enrollment.entity.js';
import { Student } from '../../students/entities/student.entity.js';
import { Course } from '../../courses/entities/course.entity.js';
import { BatchTrainer } from '../../batches/entities/batch-trainer.entity.js';
import { StudentLmsAccessStatus } from '../enums/student-lms-access-status.enum.js';
import { EnrollmentStatus } from '../../enrollments/enums/enrollment-status.enum.js';
import { StudentStatus } from '../../students/enums/student-status.enum.js';
import { BatchStatus } from '../../batches/enums/batch-status.enum.js';
import { BatchLearningSetting } from '../entities/batch-learning-setting.entity.js';
import { LmsNotificationService } from '../notifications/services/lms-notification.service.js';
import { LmsNotificationType } from '../notifications/enums/lms-notification-type.enum.js';
import { BatchLearningStatus } from '../enums/batch-learning-status.enum.js';
import { AuditLogsService } from '../../audit-logs/audit-logs.service.js';
import { DataScopeService } from '../../permissions/data-scope.service.js';
import { DataScope } from '../../permissions/enums/data-scope.enum.js';
import type { AuditRequestInfo } from '../../../common/request-info.js';

import {
  GrantStudentLmsAccessDto,
} from '../dto/grant-student-lms-access.dto.js';
import {
  SuspendStudentLmsAccessDto,
} from '../dto/suspend-student-lms-access.dto.js';
import {
  RevokeStudentLmsAccessDto,
} from '../dto/revoke-student-lms-access.dto.js';
import {
  RestoreStudentLmsAccessDto,
} from '../dto/restore-student-lms-access.dto.js';
import {
  ExtendStudentLmsAccessDto,
} from '../dto/extend-student-lms-access.dto.js';

/** PostgreSQL error code for a unique-constraint violation. */
const UNIQUE_VIOLATION = '23505';

const AUDIT_ENTITY_TYPE = 'StudentLmsAccess';

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === UNIQUE_VIOLATION
  );
}

function snapshotAccess(access: StudentLmsAccess): Record<string, unknown> {
  return {
    id: access.id,
    enrollmentId: access.enrollmentId,
    studentId: access.studentId,
    batchId: access.batchId,
    status: access.status,
    grantedAt: access.grantedAt,
    accessUntil: access.accessUntil,
    revokedAt: access.revokedAt,
    revokedBy: access.revokedBy,
    revocationReason: access.revocationReason,
  };
}

/** Keeps only values the client actually sent. */@Injectable()
export class StudentLmsAccessService {
  constructor(
    @InjectRepository(StudentLmsAccess)
    private readonly accessRepository: Repository<StudentLmsAccess>,

    @InjectRepository(Student)
    private readonly studentRepository: Repository<Student>,

    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,

    @InjectRepository(BatchTrainer)
    private readonly batchTrainerRepository: Repository<BatchTrainer>,

    @InjectRepository(BatchLearningSetting)
    private readonly batchLearningSettingRepository: Repository<BatchLearningSetting>,

    private readonly dataSource: DataSource,
    private readonly auditLogsService: AuditLogsService,
    private readonly dataScopeService: DataScopeService,
    private readonly lmsNotificationService: LmsNotificationService,
  ) {}

  /**
   * Enforces course-scoped access for the caller through the access record's
   * batch -> course.
   *
   * ALL: unrestricted. ASSIGNED: caller's trainer profile is assigned to a
   * batch of the course. OWN: caller created the course OR the student's own
   * access record.
   */
  private async assertAccessScope(
    accessId: string,
    actorUserId: string,
    permissionCode: string,
  ): Promise<{
    access: StudentLmsAccess;
    courseId: string;
  }> {
    const access = await this.accessRepository.findOne({
      where: { id: accessId },
      relations: {
        batch: {
          course: true,
        },
      },
    });

    if (!access) {
      throw new NotFoundException('LMS access record not found.');
    }

    const courseId = access.batch.course.id;

    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      permissionCode,
    );

    if (scope === DataScope.ALL) {
      return { access, courseId };
    }

    if (scope === DataScope.ASSIGNED) {
      const assigned = await this.batchTrainerRepository.findOne({
        where: {
          batch: { courseId },
          trainer: { user: { id: actorUserId } },
        },
      });

      if (!assigned) {
        throw new ForbiddenException(
          'You do not have access to this LMS access record.',
        );
      }

      return { access, courseId };
    }

    // OWN scope: course creator, or student's own access record.
    const course = await this.courseRepository.findOne({
      where: { id: courseId },
    });

    if (course && course.createdBy === actorUserId) {
      return { access, courseId };
    }

    const student = await this.studentRepository.findOne({
      where: { user: { id: actorUserId } },
    });

    if (student && student.id === access.studentId) {
      return { access, courseId };
    }

    throw new ForbiddenException(
      'You do not have access to this LMS access record.',
    );
  }

  /**
   * Validates that an enrollment is eligible for LMS access.
   */
  private async assertEnrollmentEligible(
    enrollment: Enrollment,
  ): Promise<void> {
    if (
      enrollment.status !== EnrollmentStatus.CONFIRMED &&
      enrollment.status !== EnrollmentStatus.ACTIVE
    ) {
      throw new BadRequestException(
        'Enrollment is not confirmed or active.',
      );
    }

    if (enrollment.student.status !== StudentStatus.ACTIVE) {
      throw new BadRequestException(
        'Student account is not active.',
      );
    }

    if (
      enrollment.batch.status === BatchStatus.DRAFT ||
      enrollment.batch.status === BatchStatus.COMPLETED ||
      enrollment.batch.status === BatchStatus.CANCELLED
    ) {
      throw new BadRequestException(
        'Batch is not available for LMS access.',
      );
    }

    const learningSetting =
      await this.batchLearningSettingRepository.findOne({
        where: { batchId: enrollment.batch.id },
      });

    if (
      learningSetting &&
      learningSetting.status !== BatchLearningStatus.ACTIVE
    ) {
      throw new BadRequestException(
        'Batch LMS settings are not active.',
      );
    }
  }

  async grantAccess(
    dto: GrantStudentLmsAccessDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const enrollmentRepository = manager.getRepository(Enrollment);
        const accessRepository = manager.getRepository(StudentLmsAccess);

        const enrollment = await enrollmentRepository.findOne({
          where: { id: dto.enrollmentId },
          relations: {
            student: true,
            batch: true,
          },
        });

        if (!enrollment) {
          throw new NotFoundException('Enrollment not found.');
        }

        await this.assertEnrollmentEligible(enrollment);

        const existing = await accessRepository.findOne({
          where: { enrollmentId: enrollment.id },
        });

        if (existing) {
          throw new ConflictException(
            'LMS access already exists for this enrollment.',
          );
        }

        const accessUntil = dto.accessUntil
          ? new Date(dto.accessUntil)
          : null;

        if (
          accessUntil &&
          accessUntil.getTime() <= Date.now()
        ) {
          throw new BadRequestException(
            'Access expiration must be in the future.',
          );
        }

        const access = accessRepository.create({
          enrollmentId: enrollment.id,
          studentId: enrollment.studentId,
          batchId: enrollment.batchId,
          status: StudentLmsAccessStatus.ACTIVE,
          grantedAt: new Date(),
          accessUntil,
        });

        const savedAccess = await accessRepository.save(access);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'STUDENT_LMS_ACCESS_GRANTED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: savedAccess.id,
            description: 'Student LMS access granted.',
            newValues: snapshotAccess(savedAccess),
            ...requestInfo,
          },
          manager,
        );

        await this.lmsNotificationService.publish(
          {
            recipientId: enrollment.studentId,
            type: LmsNotificationType.LMS_ACCESS_GRANTED,
            title: 'LMS access granted',
            message: `You now have access to the course: ${enrollment.batch.name}.`,
            entityType: 'student_lms_access',
            entityId: savedAccess.id,
            metadata: {
              enrollmentId: enrollment.id,
              studentId: enrollment.studentId,
              batchId: enrollment.batchId,
              courseId: enrollment.batch.courseId,
            },
          },
          manager,
        );

        return {
          message: 'Student LMS access granted successfully.',
          data: savedAccess,
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'LMS access already exists for this enrollment.',
        );
      }

      throw error;
    }
  }

  async findAll(actorUserId: string) {
    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      'lms.access.read',
    );

    const where: Record<string, unknown> = {};

    if (scope === DataScope.ASSIGNED) {
      const assignedBatches = await this.batchTrainerRepository.find({
        where: {
          trainer: { user: { id: actorUserId } },
        },
        relations: {
          batch: true,
        },
      });

      const batchIds = assignedBatches.map(
        (bt) => bt.batchId,
      );

      if (batchIds.length === 0) {
        return { data: [] };
      }

      where.batchId = { $in: batchIds };
    } else if (scope === DataScope.OWN) {
      const student = await this.studentRepository.findOne({
        where: { user: { id: actorUserId } },
      });

      if (!student) {
        return { data: [] };
      }

      where.studentId = student.id;
    }

    const accesses = await this.accessRepository.find({
      where,
      relations: {
        enrollment: {
          student: true,
          batch: true,
        },
        batch: {
          course: true,
        },
      },
      order: {
        createdAt: 'DESC',
      },
    });

    return {
      data: accesses,
    };
  }

  async findOne(
    id: string,
    actorUserId: string,
  ) {
    const { access } = await this.assertAccessScope(
      id,
      actorUserId,
      'lms.access.read',
    );

    return {
      data: access,
    };
  }

  async myAccess(actorUserId: string) {
    const student = await this.studentRepository.findOne({
      where: { user: { id: actorUserId } },
    });

    if (!student) {
      throw new NotFoundException('Student profile not found.');
    }

    const accesses = await this.accessRepository.find({
      where: {
        studentId: student.id,
      },
      relations: {
        enrollment: {
          student: true,
          batch: true,
        },
        batch: {
          course: true,
        },
      },
      order: {
        createdAt: 'DESC',
      },
    });

    return {
      data: accesses,
    };
  }

  async suspendAccess(
    id: string,
    dto: SuspendStudentLmsAccessDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const accessRepository = manager.getRepository(StudentLmsAccess);

        const access = await accessRepository.findOne({
          where: { id },
        });

        if (!access) {
          throw new NotFoundException('LMS access record not found.');
        }

        await this.assertAccessScope(
          id,
          actorUserId,
          'lms.access.suspend',
        );

        if (access.status !== StudentLmsAccessStatus.ACTIVE) {
          throw new BadRequestException(
            'Only active access can be suspended.',
          );
        }

        const oldValues = snapshotAccess(access);

        access.status = StudentLmsAccessStatus.SUSPENDED;

        const saved = await accessRepository.save(access);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'STUDENT_LMS_ACCESS_SUSPENDED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: saved.id,
            description: dto.reason,
            oldValues,
            newValues: snapshotAccess(saved),
            ...requestInfo,
          },
          manager,
        );

        await this.lmsNotificationService.publish(
          {
            recipientId: access.studentId,
            type: LmsNotificationType.LMS_ACCESS_SUSPENDED,
            title: 'LMS access suspended',
            message: `Your access to ${access.batch.name} has been suspended. ${dto.reason}`,
            entityType: 'student_lms_access',
            entityId: saved.id,
            metadata: {
              studentId: access.studentId,
              batchId: access.batchId,
              reason: dto.reason,
            },
          },
          manager,
        );

        return {
          message: 'Student LMS access suspended successfully.',
          data: saved,
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'A conflict occurred while suspending access.',
        );
      }

      throw error;
    }
  }

  async restoreAccess(
    id: string,
    dto: RestoreStudentLmsAccessDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const accessRepository = manager.getRepository(StudentLmsAccess);

        const access = await accessRepository.findOne({
          where: { id },
        });

        if (!access) {
          throw new NotFoundException('LMS access record not found.');
        }

        await this.assertAccessScope(
          id,
          actorUserId,
          'lms.access.restore',
        );

        if (access.status !== StudentLmsAccessStatus.SUSPENDED) {
          throw new BadRequestException(
            'Only suspended access can be restored.',
          );
        }

        if (
          access.accessUntil &&
          access.accessUntil <= new Date()
        ) {
          throw new BadRequestException(
            'Access has expired and cannot be restored.',
          );
        }

        const enrollment = await manager.findOne(Enrollment, {
          where: { id: access.enrollmentId },
        });

        if (!enrollment) {
          throw new NotFoundException('Enrollment not found.');
        }

        await this.assertEnrollmentEligible(enrollment);

        const oldValues = snapshotAccess(access);

        access.status = StudentLmsAccessStatus.ACTIVE;

        const saved = await accessRepository.save(access);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'STUDENT_LMS_ACCESS_RESTORED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: saved.id,
            description: dto.reason ?? 'Student LMS access restored.',
            oldValues,
            newValues: snapshotAccess(saved),
            ...requestInfo,
          },
          manager,
        );

        return {
          message: 'Student LMS access restored successfully.',
          data: saved,
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'A conflict occurred while restoring access.',
        );
      }

      throw error;
    }
  }

  async revokeAccess(
    id: string,
    dto: RevokeStudentLmsAccessDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const accessRepository = manager.getRepository(StudentLmsAccess);

        const access = await accessRepository.findOne({
          where: { id },
        });

        if (!access) {
          throw new NotFoundException('LMS access record not found.');
        }

        await this.assertAccessScope(
          id,
          actorUserId,
          'lms.access.revoke',
        );

        if (
          access.status === StudentLmsAccessStatus.REVOKED ||
          access.status === StudentLmsAccessStatus.EXPIRED
        ) {
          throw new BadRequestException(
            'This access cannot be revoked again.',
          );
        }

        const oldValues = snapshotAccess(access);

        access.status = StudentLmsAccessStatus.REVOKED;
        access.revokedAt = new Date();
        access.revokedBy = actorUserId;
        access.revocationReason = dto.reason;

        const saved = await accessRepository.save(access);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'STUDENT_LMS_ACCESS_REVOKED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: saved.id,
            description: dto.reason,
            oldValues,
            newValues: snapshotAccess(saved),
            ...requestInfo,
          },
          manager,
        );

        await this.lmsNotificationService.publish(
          {
            recipientId: access.studentId,
            type: LmsNotificationType.LMS_ACCESS_REVOKED,
            title: 'LMS access revoked',
            message: `Your access to ${access.batch.name} has been revoked. ${dto.reason}`,
            entityType: 'student_lms_access',
            entityId: saved.id,
            metadata: {
              studentId: access.studentId,
              batchId: access.batchId,
              reason: dto.reason,
            },
          },
          manager,
        );

        return {
          message: 'Student LMS access revoked successfully.',
          data: saved,
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'A conflict occurred while revoking access.',
        );
      }

      throw error;
    }
  }

  async extendAccess(
    id: string,
    dto: ExtendStudentLmsAccessDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const accessRepository = manager.getRepository(StudentLmsAccess);

        const access = await accessRepository.findOne({
          where: { id },
        });

        if (!access) {
          throw new NotFoundException('LMS access record not found.');
        }

        await this.assertAccessScope(
          id,
          actorUserId,
          'lms.access.extend',
        );

        const accessUntil = new Date(dto.accessUntil);

        if (accessUntil.getTime() <= Date.now()) {
          throw new BadRequestException(
            'Access expiration must be in the future.',
          );
        }

        if (
          access.accessUntil &&
          accessUntil.getTime() <=
            access.accessUntil.getTime()
        ) {
          throw new BadRequestException(
            'New expiration must be later than the current one.',
          );
        }

        const oldValues = snapshotAccess(access);

        access.accessUntil = accessUntil;

        const saved = await accessRepository.save(access);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'STUDENT_LMS_ACCESS_EXTENDED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: saved.id,
            description: 'Student LMS access expiration extended.',
            oldValues,
            newValues: snapshotAccess(saved),
            ...requestInfo,
          },
          manager,
        );

        await this.lmsNotificationService.publish(
          {
            recipientId: access.studentId,
            type: LmsNotificationType.LMS_ACCESS_GRANTED,
            title: 'LMS access extended',
            message: `Your access to ${access.batch.name} has been extended until ${access.accessUntil?.toISOString()}.`,
            entityType: 'student_lms_access',
            entityId: saved.id,
            metadata: {
              studentId: access.studentId,
              batchId: access.batchId,
              accessUntil: access.accessUntil,
            },
          },
          manager,
        );

        return {
          message: 'Student LMS access extended successfully.',
          data: saved,
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'A conflict occurred while extending access.',
        );
      }

      throw error;
    }
  }

  async expireAccess(accessId: string) {
    const access = await this.accessRepository.findOne({
      where: { id: accessId },
    });

    if (!access) {
      throw new NotFoundException('LMS access record not found.');
    }

    if (access.status !== StudentLmsAccessStatus.ACTIVE) {
      return access;
    }

    access.status = StudentLmsAccessStatus.EXPIRED;

    return this.accessRepository.save(access);
  }
}
