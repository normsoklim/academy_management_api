import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';

import { LearningModule } from '../entities/learning-module.entity.js';
import { Lesson } from '../entities/lesson.entity.js';
import { Course } from '../../courses/entities/course.entity.js';
import { BatchTrainer } from '../../batches/entities/batch-trainer.entity.js';
import { LearningModuleStatus } from '../enums/learning-module-status.enum.js';
import { LessonStatus } from '../enums/lesson-status.enum.js';
import { AuditLogsService } from '../../audit-logs/audit-logs.service.js';
import { DataScopeService } from '../../permissions/data-scope.service.js';
import { DataScope } from '../../permissions/enums/data-scope.enum.js';
import type { AuditRequestInfo } from '../../../common/request-info.js';
import { LmsNotificationService } from '../notifications/services/lms-notification.service.js';
import { LmsNotificationType } from '../notifications/enums/lms-notification-type.enum.js';
import { StudentLmsAccess } from '../entities/student-lms-access.entity.js';
import { StudentLmsAccessStatus } from '../enums/student-lms-access-status.enum.js';

import { CreateLearningModuleDto } from '../dto/learning-modules/create-learning-module.dto.js';
import { UpdateLearningModuleDto } from '../dto/learning-modules/update-learning-module.dto.js';
import { ReorderLearningModulesDto } from '../dto/learning-modules/reorder-learning-modules.dto.js';

/** PostgreSQL error code for a unique-constraint violation. */
const UNIQUE_VIOLATION = '23505';

const AUDIT_ENTITY_TYPE = 'LearningModule';

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === UNIQUE_VIOLATION
  );
}

function snapshotModule(module: LearningModule): Record<string, unknown> {
  return {
    id: module.id,
    courseId: module.courseId,
    title: module.title,
    description: module.description ?? null,
    displayOrder: module.displayOrder,
    status: module.status,
  };
}

/** Keeps only values the client actually sent. */
function pickDefinedFields(dto: object): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(dto).filter(([, value]) => value !== undefined),
  );
}

@Injectable()
export class LearningModulesService {
  constructor(
    @InjectRepository(LearningModule)
    private readonly moduleRepository: Repository<LearningModule>,

    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,

    @InjectRepository(BatchTrainer)
    private readonly batchTrainerRepository: Repository<BatchTrainer>,

    @InjectRepository(StudentLmsAccess)
    private readonly studentLmsAccessRepository: Repository<StudentLmsAccess>,

    private readonly dataSource: DataSource,
    private readonly auditLogsService: AuditLogsService,
    private readonly dataScopeService: DataScopeService,
    private readonly lmsNotificationService: LmsNotificationService,
  ) {}

  /**
   * Enforces course-scoped access for the caller.
   * ALL: unrestricted. OWN: caller created the course. ASSIGNED: caller's
   * trainer profile is assigned to a batch of the course.
   */
  private async assertCourseAccess(
    courseId: string,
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

    const course = await this.courseRepository.findOne({
      where: { id: courseId },
    });

    if (!course) {
      throw new NotFoundException('Course not found.');
    }

    if (scope === DataScope.OWN) {
      if (course.createdBy === actorUserId) {
        return;
      }

      throw new ForbiddenException('You do not have access to this course.');
    }

    const assigned = await this.batchTrainerRepository.findOne({
      where: {
        batch: { courseId },
        trainer: { user: { id: actorUserId } },
      },
    });

    if (!assigned) {
      throw new ForbiddenException('You do not have access to this course.');
    }
  }

  async create(
    courseId: string,
    dto: CreateLearningModuleDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const moduleRepository = manager.getRepository(LearningModule);
        const courseRepository = manager.getRepository(Course);

        const course = await courseRepository.findOne({
          where: { id: courseId },
        });

        if (!course) {
          throw new NotFoundException('Course not found.');
        }

        await this.assertCourseAccess(
          courseId,
          actorUserId,
          'lms.module.create',
        );

        const existing = await moduleRepository.findOne({
          where: {
            courseId,
            displayOrder: dto.displayOrder,
          },
        });

        if (existing) {
          throw new ConflictException(
            'A module already uses this display order.',
          );
        }

        const module = moduleRepository.create({
          courseId,
          title: dto.title,
          description: dto.description ?? null,
          displayOrder: dto.displayOrder,
          status: LearningModuleStatus.DRAFT,
          createdBy: actorUserId,
        });

        const saved = await moduleRepository.save(module);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'MODULE_CREATED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: saved.id,
            description: `Created learning module: ${saved.title}`,
            newValues: snapshotModule(saved),
            ...requestInfo,
          },
          manager,
        );

        return {
          message: 'Learning module created successfully.',
          data: saved,
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'A module already uses this display order.',
        );
      }

      throw error;
    }
  }

  async findAll(courseId: string, actorUserId: string) {
    const course = await this.courseRepository.findOne({
      where: { id: courseId },
    });

    if (!course) {
      throw new NotFoundException('Course not found.');
    }

    await this.assertCourseAccess(
      courseId,
      actorUserId,
      'lms.module.read',
    );

    const modules = await this.moduleRepository.find({
      where: { courseId },
      relations: {
        lessons: true,
      },
      order: {
        displayOrder: 'ASC',
      },
    });

    return {
      data: modules,
    };
  }

  async findOne(id: string, actorUserId: string) {
    const module = await this.moduleRepository.findOne({
      where: { id },
      relations: {
        course: true,
        lessons: true,
      },
    });

    if (!module) {
      throw new NotFoundException('Learning module not found.');
    }

    await this.assertCourseAccess(
      module.courseId,
      actorUserId,
      'lms.module.read',
    );

    return {
      data: module,
    };
  }

  async update(
    id: string,
    dto: UpdateLearningModuleDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const moduleRepository = manager.getRepository(LearningModule);

        const module = await moduleRepository.findOne({
          where: { id },
        });

        if (!module) {
          throw new NotFoundException('Learning module not found.');
        }

        await this.assertCourseAccess(
          module.courseId,
          actorUserId,
          'lms.module.update',
        );

        if (module.status === LearningModuleStatus.ARCHIVED) {
          throw new BadRequestException(
            'Archived modules cannot be edited.',
          );
        }

        const oldValues = snapshotModule(module);

        if (dto.displayOrder !== undefined) {
          const duplicate = await moduleRepository.findOne({
            where: {
              courseId: module.courseId,
              displayOrder: dto.displayOrder,
            },
          });

          if (duplicate && duplicate.id !== module.id) {
            throw new ConflictException(
              'Another module already uses this display order.',
            );
          }
        }

        Object.assign(module, pickDefinedFields(dto));
        module.updatedBy = actorUserId;

        const saved = await moduleRepository.save(module);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'MODULE_UPDATED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: id,
            description: `Updated learning module: ${saved.title}`,
            oldValues,
            newValues: snapshotModule(saved),
            ...requestInfo,
          },
          manager,
        );

        return {
          message: 'Learning module updated successfully.',
          data: saved,
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'Another module already uses this display order.',
        );
      }

      throw error;
    }
  }

  async reorder(
    courseId: string,
    dto: ReorderLearningModulesDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    const { moduleIds } = dto;

    const uniqueIds = new Set(moduleIds);

    if (uniqueIds.size !== moduleIds.length) {
      throw new BadRequestException('Duplicate module IDs are not allowed.');
    }

    try {
      return await this.dataSource.transaction(async (manager) => {
        const moduleRepository = manager.getRepository(LearningModule);

        await this.assertCourseAccess(
          courseId,
          actorUserId,
          'lms.module.reorder',
        );

        const modules = await moduleRepository.find({
          where: {
            id: In(moduleIds),
            courseId,
          },
        });

        if (modules.length !== moduleIds.length) {
          throw new NotFoundException(
            'One or more modules were not found or do not belong to this course.',
          );
        }

        // Phase 1: move every target module to a unique temporary order so the
        // unique (courseId, displayOrder) constraint is never violated mid-swap.
        modules.forEach((module, index) => {
          module.displayOrder = -(index + 1);
          module.updatedBy = actorUserId;
        });

        await moduleRepository.save(modules);

        // Phase 2: assign the final display orders.
        modules.forEach((module) => {
          const position = moduleIds.indexOf(module.id);
          module.displayOrder = position + 1;
          module.updatedBy = actorUserId;
        });

        await moduleRepository.save(modules);

        const ordered = await moduleRepository.find({
          where: { courseId },
          order: {
            displayOrder: 'ASC',
          },
        });

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'MODULE_REORDERED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: courseId,
            description: 'Learning modules reordered.',
            newValues: {
              courseId,
              moduleIds,
            },
            ...requestInfo,
          },
          manager,
        );

        return {
          message: 'Learning modules reordered successfully.',
          data: ordered,
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'Failed to reorder modules due to a display order conflict.',
        );
      }

      throw error;
    }
  }

  async publish(
    id: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const moduleRepository = manager.getRepository(LearningModule);
        const lessonRepository = manager.getRepository(Lesson);

        const module = await moduleRepository.findOne({
          where: { id },
        });

        if (!module) {
          throw new NotFoundException('Learning module not found.');
        }

        await this.assertCourseAccess(
          module.courseId,
          actorUserId,
          'lms.module.publish',
        );

        if (module.status === LearningModuleStatus.ARCHIVED) {
          throw new BadRequestException(
            'An archived module must be restored before publishing.',
          );
        }

        const publishedLessons = await lessonRepository.count({
          where: {
            module: { id },
            status: LessonStatus.PUBLISHED,
          },
        });

        if (publishedLessons === 0) {
          throw new BadRequestException(
            'Add and publish at least one lesson before publishing this module.',
          );
        }

        const oldValues = snapshotModule(module);

        module.status = LearningModuleStatus.PUBLISHED;
        module.updatedBy = actorUserId;

        const saved = await moduleRepository.save(module);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'MODULE_PUBLISHED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: id,
            description: 'Learning module published.',
            oldValues,
            newValues: snapshotModule(saved),
            ...requestInfo,
          },
          manager,
        );

        await this.notifyBatchStudents(
          manager,
          saved.courseId,
          LmsNotificationType.LMS_MODULE_PUBLISHED,
          'New module published',
          `A new module "${saved.title}" is now available in your course.`,
          { courseId: saved.courseId, moduleId: saved.id },
        );

        return {
          message: 'Learning module published successfully.',
          data: saved,
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'A module already uses this display order.',
        );
      }

      throw error;
    }
  }

  async archive(
    id: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const moduleRepository = manager.getRepository(LearningModule);

        const module = await moduleRepository.findOne({
          where: { id },
        });

        if (!module) {
          throw new NotFoundException('Learning module not found.');
        }

        await this.assertCourseAccess(
          module.courseId,
          actorUserId,
          'lms.module.archive',
        );

        const oldValues = snapshotModule(module);

        module.status = LearningModuleStatus.ARCHIVED;
        module.updatedBy = actorUserId;

        const saved = await moduleRepository.save(module);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'MODULE_ARCHIVED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: id,
            description: 'Learning module archived.',
            oldValues,
            newValues: snapshotModule(saved),
            ...requestInfo,
          },
          manager,
        );

        return {
          message: 'Learning module archived successfully.',
          data: saved,
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'A module already uses this display order.',
        );
      }

      throw error;
    }
  }

  private async notifyBatchStudents(
    manager: EntityManager,
    courseId: string,
    type: LmsNotificationType,
    title: string,
    message: string,
    metadata: Record<string, unknown>,
  ) {
    const accessRepository = manager.getRepository(StudentLmsAccess);

    const accesses = await accessRepository.find({
      where: {
        status: StudentLmsAccessStatus.ACTIVE,
        batch: {
          courseId,
        },
      },
      relations: {
        student: true,
      },
    });

    for (const access of accesses) {
      await this.lmsNotificationService.publish(
        {
          recipientId: access.student.userId ?? access.studentId,
          type,
          title,
          message,
          entityType: 'LearningModule',
          metadata,
        },
        manager,
      );
    }
  }
}
