import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';

import { Lesson } from '../entities/lesson.entity.js';
import { LearningModule } from '../entities/learning-module.entity.js';
import { Course } from '../../courses/entities/course.entity.js';
import { BatchTrainer } from '../../batches/entities/batch-trainer.entity.js';
import { LessonStatus } from '../enums/lesson-status.enum.js';
import { LessonType } from '../enums/lesson-type.enum.js';
import { LearningModuleStatus } from '../enums/learning-module-status.enum.js';
import { AuditLogsService } from '../../audit-logs/audit-logs.service.js';
import { DataScopeService } from '../../permissions/data-scope.service.js';
import { DataScope } from '../../permissions/enums/data-scope.enum.js';
import type { AuditRequestInfo } from '../../../common/request-info.js';
import { LmsNotificationService } from '../notifications/services/lms-notification.service.js';
import { LmsNotificationType } from '../notifications/enums/lms-notification-type.enum.js';
import { StudentLmsAccess } from '../entities/student-lms-access.entity.js';
import { StudentLmsAccessStatus } from '../enums/student-lms-access-status.enum.js';

import { CreateLessonDto } from '../dto/lessons/create-lesson.dto.js';
import { UpdateLessonDto } from '../dto/lessons/update-lesson.dto.js';
import { ReorderLessonsDto } from '../dto/lessons/reorder-lessons.dto.js';

/** PostgreSQL error code for a unique-constraint violation. */
const UNIQUE_VIOLATION = '23505';

const AUDIT_ENTITY_TYPE = 'Lesson';

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === UNIQUE_VIOLATION
  );
}

function snapshotLesson(lesson: Lesson): Record<string, unknown> {
  return {
    id: lesson.id,
    moduleId: lesson.moduleId,
    title: lesson.title,
    description: lesson.description ?? null,
    lessonType: lesson.lessonType,
    content: lesson.content ?? null,
    durationMinutes: lesson.durationMinutes,
    isRequired: lesson.isRequired,
    displayOrder: lesson.displayOrder,
    status: lesson.status,
    publishedAt: lesson.publishedAt ?? null,
  };
}

/** Keeps only values the client actually sent. */
function pickDefinedFields(dto: object): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(dto).filter(([, value]) => value !== undefined),
  );
}

@Injectable()
export class LessonsService {
  constructor(
    @InjectRepository(Lesson)
    private readonly lessonRepository: Repository<Lesson>,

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
   * Enforces course-scoped access for the caller through the parent module.
   * ALL: unrestricted. OWN: caller created the course. ASSIGNED: caller's
   * trainer profile is assigned to a batch of the course.
   */
  private async assertModuleAccess(
    moduleId: string,
    actorUserId: string,
    permissionCode: string,
  ): Promise<LearningModule> {
    const module = await this.moduleRepository.findOne({
      where: { id: moduleId },
      relations: {
        course: true,
      },
    });

    if (!module) {
      throw new NotFoundException('Learning module not found.');
    }

    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      permissionCode,
    );

    if (scope === DataScope.ALL) {
      return module;
    }

    const courseId = module.course.id;

    if (scope === DataScope.OWN) {
      const course = await this.courseRepository.findOne({
        where: { id: courseId },
      });

      if (course && course.createdBy === actorUserId) {
        return module;
      }

      throw new ForbiddenException('You do not have access to this module.');
    }

    const assigned = await this.batchTrainerRepository.findOne({
      where: {
        batch: { courseId },
        trainer: { user: { id: actorUserId } },
      },
    });

    if (!assigned) {
      throw new ForbiddenException('You do not have access to this module.');
    }

    return module;
  }

  async create(
    moduleId: string,
    dto: CreateLessonDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const lessonRepository = manager.getRepository(Lesson);
        const moduleRepository = manager.getRepository(LearningModule);

        const module = await moduleRepository.findOne({
          where: { id: moduleId },
        });

        if (!module) {
          throw new NotFoundException('Learning module not found.');
        }

        await this.assertModuleAccess(
          moduleId,
          actorUserId,
          'lms.lesson.create',
        );

        if (module.status !== LearningModuleStatus.PUBLISHED) {
          throw new BadRequestException(
            'Lessons can only be created in a published module.',
          );
        }

        const duplicate = await lessonRepository.findOne({
          where: {
            moduleId,
            displayOrder: dto.displayOrder,
          },
        });

        if (duplicate) {
          throw new ConflictException(
            'A lesson already uses this display order.',
          );
        }

        const lesson = lessonRepository.create({
          moduleId,
          title: dto.title,
          description: dto.description ?? null,
          lessonType: dto.lessonType,
          content: dto.content ?? null,
          durationMinutes: dto.durationMinutes,
          isRequired: dto.isRequired ?? true,
          displayOrder: dto.displayOrder,
          status: LessonStatus.DRAFT,
          createdBy: actorUserId,
        });

        const saved = await lessonRepository.save(lesson);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'LESSON_CREATED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: saved.id,
            description: `Created lesson: ${saved.title}`,
            newValues: snapshotLesson(saved),
            ...requestInfo,
          },
          manager,
        );

        return {
          message: 'Lesson created successfully.',
          data: saved,
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'A lesson already uses this display order.',
        );
      }

      throw error;
    }
  }

  async findAll(moduleId: string, actorUserId: string) {
    const module = await this.moduleRepository.findOne({
      where: { id: moduleId },
    });

    if (!module) {
      throw new NotFoundException('Learning module not found.');
    }

    await this.assertModuleAccess(
      moduleId,
      actorUserId,
      'lms.lesson.read',
    );

    const lessons = await this.lessonRepository.find({
      where: { moduleId },
      order: {
        displayOrder: 'ASC',
      },
    });

    return {
      data: lessons,
    };
  }

  async findOne(id: string, actorUserId: string) {
    const lesson = await this.lessonRepository.findOne({
      where: { id },
      relations: {
        module: true,
      },
    });

    if (!lesson) {
      throw new NotFoundException('Lesson not found.');
    }

    await this.assertModuleAccess(
      lesson.moduleId,
      actorUserId,
      'lms.lesson.read',
    );

    return {
      data: lesson,
    };
  }

  async update(
    id: string,
    dto: UpdateLessonDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const lessonRepository = manager.getRepository(Lesson);

        const lesson = await lessonRepository.findOne({
          where: { id },
        });

        if (!lesson) {
          throw new NotFoundException('Lesson not found.');
        }

        await this.assertModuleAccess(
          lesson.moduleId,
          actorUserId,
          'lms.lesson.update',
        );

        if (lesson.status === LessonStatus.ARCHIVED) {
          throw new BadRequestException(
            'Archived lessons cannot be edited.',
          );
        }

        const oldValues = snapshotLesson(lesson);

        if (dto.displayOrder !== undefined) {
          const duplicate = await lessonRepository.findOne({
            where: {
              moduleId: lesson.moduleId,
              displayOrder: dto.displayOrder,
            },
          });

          if (duplicate && duplicate.id !== lesson.id) {
            throw new ConflictException(
              'Another lesson already uses this display order.',
            );
          }
        }

        Object.assign(lesson, pickDefinedFields(dto));
        lesson.updatedBy = actorUserId;

        const saved = await lessonRepository.save(lesson);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'LESSON_UPDATED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: id,
            description: `Updated lesson: ${saved.title}`,
            oldValues,
            newValues: snapshotLesson(saved),
            ...requestInfo,
          },
          manager,
        );

        return {
          message: 'Lesson updated successfully.',
          data: saved,
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'Another lesson already uses this display order.',
        );
      }

      throw error;
    }
  }

  async reorder(
    moduleId: string,
    dto: ReorderLessonsDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    const { lessonIds } = dto;

    const uniqueIds = new Set(lessonIds);

    if (uniqueIds.size !== lessonIds.length) {
      throw new BadRequestException('Duplicate lesson IDs are not allowed.');
    }

    try {
      return await this.dataSource.transaction(async (manager) => {
        const lessonRepository = manager.getRepository(Lesson);
        const moduleRepository = manager.getRepository(LearningModule);

        const module = await moduleRepository.findOne({
          where: { id: moduleId },
        });

        if (!module) {
          throw new NotFoundException('Learning module not found.');
        }

        await this.assertModuleAccess(
          moduleId,
          actorUserId,
          'lms.lesson.reorder',
        );

        const lessons = await lessonRepository.find({
          where: {
            moduleId,
          },
        });

        if (lessons.length !== lessonIds.length) {
          throw new BadRequestException(
            'You must provide all lessons belonging to this module.',
          );
        }

        const existingIds = new Set(lessons.map((lesson) => lesson.id));

        if (!lessonIds.every((id) => existingIds.has(id))) {
          throw new BadRequestException(
            'One or more lessons do not belong to this module.',
          );
        }

        // Phase 1: move every target lesson to a unique temporary order so the
        // unique (moduleId, displayOrder) constraint is never violated mid-swap.
        lessons.forEach((lesson, index) => {
          lesson.displayOrder = -(index + 1);
          lesson.updatedBy = actorUserId;
        });

        await lessonRepository.save(lessons);

        // Phase 2: assign the final display orders.
        lessons.forEach((lesson) => {
          const position = lessonIds.indexOf(lesson.id);
          lesson.displayOrder = position + 1;
          lesson.updatedBy = actorUserId;
        });

        await lessonRepository.save(lessons);

        const ordered = await lessonRepository.find({
          where: { moduleId },
          order: {
            displayOrder: 'ASC',
          },
        });

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'LESSON_REORDERED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: moduleId,
            description: 'Lessons reordered.',
            newValues: {
              moduleId,
              lessonIds,
            },
            ...requestInfo,
          },
          manager,
        );

        return {
          message: 'Lessons reordered successfully.',
          data: ordered,
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'Failed to reorder lessons due to a display order conflict.',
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
        const lessonRepository = manager.getRepository(Lesson);

        const lesson = await lessonRepository.findOne({
          where: { id },
        });

        if (!lesson) {
          throw new NotFoundException('Lesson not found.');
        }

        const module = await this.assertModuleAccess(
          lesson.moduleId,
          actorUserId,
          'lms.lesson.publish',
        );

        if (module.status !== LearningModuleStatus.PUBLISHED) {
          throw new BadRequestException(
            'Publish the parent module before publishing this lesson.',
          );
        }

        if (lesson.status === LessonStatus.ARCHIVED) {
          throw new BadRequestException(
            'Archived lessons cannot be published.',
          );
        }

        if (lesson.lessonType === LessonType.TEXT && !lesson.content?.trim()) {
          throw new BadRequestException(
            'Text lessons must contain learning content.',
          );
        }

        const oldValues = snapshotLesson(lesson);

        lesson.status = LessonStatus.PUBLISHED;
        lesson.publishedAt = new Date();
        lesson.updatedBy = actorUserId;

        const saved = await lessonRepository.save(lesson);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'LESSON_PUBLISHED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: id,
            description: 'Lesson published.',
            oldValues,
            newValues: snapshotLesson(saved),
            ...requestInfo,
          },
          manager,
        );

        await this.notifyBatchStudents(
          manager,
          module.courseId,
          LmsNotificationType.LMS_LESSON_PUBLISHED,
          'New lesson published',
          `A new lesson "${saved.title}" is now available.`,
          { courseId: module.courseId, moduleId: saved.moduleId, lessonId: saved.id },
        );

        return {
          message: 'Lesson published successfully.',
          data: saved,
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'A lesson already uses this display order.',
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
        const lessonRepository = manager.getRepository(Lesson);

        const lesson = await lessonRepository.findOne({
          where: { id },
        });

        if (!lesson) {
          throw new NotFoundException('Lesson not found.');
        }

        await this.assertModuleAccess(
          lesson.moduleId,
          actorUserId,
          'lms.lesson.archive',
        );

        const oldValues = snapshotLesson(lesson);

        lesson.status = LessonStatus.ARCHIVED;
        lesson.updatedBy = actorUserId;

        const saved = await lessonRepository.save(lesson);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'LESSON_ARCHIVED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: id,
            description: 'Lesson archived.',
            oldValues,
            newValues: snapshotLesson(saved),
            ...requestInfo,
          },
          manager,
        );

        return {
          message: 'Lesson archived successfully.',
          data: saved,
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'A lesson already uses this display order.',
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
          entityType: 'Lesson',
          metadata,
        },
        manager,
      );
    }
  }
}
