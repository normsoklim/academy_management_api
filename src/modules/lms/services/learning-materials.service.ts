import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { randomUUID } from 'crypto';

import { ConfigService } from '@nestjs/config';

import { LearningMaterial } from '../entities/learning-material.entity.js';
import { Lesson } from '../entities/lesson.entity.js';
import { Course } from '../../courses/entities/course.entity.js';
import { BatchTrainer } from '../../batches/entities/batch-trainer.entity.js';
import { BatchLessonAvailability } from '../entities/batch-lesson-availability.entity.js';
import { StudentLmsAccess } from '../entities/student-lms-access.entity.js';
import { Enrollment } from '../../enrollments/entities/enrollment.entity.js';
import { Student } from '../../students/entities/student.entity.js';
import { LearningMaterialType } from '../enums/learning-material-type.enum.js';
import { StudentLmsAccessStatus } from '../enums/student-lms-access-status.enum.js';
import { AuditLogsService } from '../../audit-logs/audit-logs.service.js';
import { DataScopeService } from '../../permissions/data-scope.service.js';
import { DataScope } from '../../permissions/enums/data-scope.enum.js';
import type { AuditRequestInfo } from '../../../common/request-info.js';
import { LmsNotificationService } from '../notifications/services/lms-notification.service.js';
import { LmsNotificationType } from '../notifications/enums/lms-notification-type.enum.js';
import { LearningMaterialStorageService } from '../storage/learning-material-storage.service.js';
import { CreateLearningMaterialLinkDto } from '../dto/learning-materials/create-learning-material-link.dto.js';
import { UpdateLearningMaterialDto } from '../dto/learning-materials/update-learning-material.dto.js';
import { validateLearningMaterialFile } from '../validators/learning-material-file.validator.js';

/** PostgreSQL error code for a unique-constraint violation. */
const UNIQUE_VIOLATION = '23505';

const AUDIT_ENTITY_TYPE = 'LearningMaterial';

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === UNIQUE_VIOLATION
  );
}

function snapshotMaterial(material: LearningMaterial): Record<string, unknown> {
  return {
    id: material.id,
    lessonId: material.lessonId,
    title: material.title,
    description: material.description ?? null,
    materialType: material.materialType,
    storageKey: material.storageKey,
    originalFilename: material.originalFilename,
    mimeType: material.mimeType,
    fileSizeBytes: material.fileSizeBytes,
    externalUrl: material.externalUrl,
    displayOrder: material.displayOrder,
    isDownloadable: material.isDownloadable,
  };
}

/** Keeps only values the client actually sent. */
function pickDefinedFields(dto: object): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(dto).filter(([, value]) => value !== undefined),
  );
}

@Injectable()
export class LearningMaterialsService {
  constructor(
    @InjectRepository(LearningMaterial)
    private readonly materialRepository: Repository<LearningMaterial>,

    @InjectRepository(Lesson)
    private readonly lessonRepository: Repository<Lesson>,

    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,

    @InjectRepository(BatchTrainer)
    private readonly batchTrainerRepository: Repository<BatchTrainer>,

    @InjectRepository(BatchLessonAvailability)
    private readonly batchLessonAvailabilityRepository: Repository<
      BatchLessonAvailability
    >,

    @InjectRepository(StudentLmsAccess)
    private readonly studentLmsAccessRepository: Repository<StudentLmsAccess>,

    @InjectRepository(Enrollment)
    private readonly enrollmentRepository: Repository<Enrollment>,

    @InjectRepository(Student)
    private readonly studentRepository: Repository<Student>,

    private readonly storageService: LearningMaterialStorageService,

    private readonly dataSource: DataSource,
    private readonly auditLogsService: AuditLogsService,
    private readonly dataScopeService: DataScopeService,
    private readonly configService: ConfigService,
    private readonly lmsNotificationService: LmsNotificationService,
  ) {}

  /**
   * Enforces course-scoped access for the caller through the parent material's
   * lesson -> module -> course.
   *
   * ALL: unrestricted. OWN: caller created the course OR (for students) has an
   * active enrollment with LMS access in a batch of the course. ASSIGNED:
   * caller's trainer profile is assigned to a batch of the course.
   */
  private async assertMaterialAccess(
    materialId: string,
    actorUserId: string,
    permissionCode: string,
  ): Promise<{
    material: LearningMaterial;
    courseId: string;
    isStudentAccess: boolean;
  }> {
    const material = await this.materialRepository.findOne({
      where: { id: materialId },
      relations: {
        lesson: {
          module: {
            course: true,
          },
        },
      },
    });

    if (!material) {
      throw new NotFoundException('Learning material not found.');
    }

    const courseId = material.lesson.module.course.id;

    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      permissionCode,
    );

    if (scope === DataScope.ALL) {
      return { material, courseId, isStudentAccess: false };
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
          'You do not have access to this material.',
        );
      }

      return { material, courseId, isStudentAccess: false };
    }

    // OWN scope: course creator, or student with active enrollment + LMS access.
    const course = await this.courseRepository.findOne({
      where: { id: courseId },
    });

    if (course && course.createdBy === actorUserId) {
      return { material, courseId, isStudentAccess: false };
    }

    const student = await this.studentRepository.findOne({
      where: { user: { id: actorUserId } },
    });

    if (student) {
      const enrollment = await this.enrollmentRepository.findOne({
        where: {
          studentId: student.id,
          batch: { courseId },
        },
        relations: {
          batch: true,
        },
      });

      if (!enrollment) {
        throw new ForbiddenException(
          'You do not have access to this material.',
        );
      }

      const lmsAccess = await this.studentLmsAccessRepository.findOne({
        where: {
          enrollmentId: enrollment.id,
          status: StudentLmsAccessStatus.ACTIVE,
        },
      });

      if (!lmsAccess) {
        throw new ForbiddenException(
          'You do not have active LMS access for this course.',
        );
      }

      return { material, courseId, isStudentAccess: true };
    }

    throw new ForbiddenException(
      'You do not have access to this material.',
    );
  }

  /**
   * Enforces course-scoped access for the caller through a lesson's course,
   * used for create/upload operations where no material exists yet.
   *
   * ALL: unrestricted. ASSIGNED: caller's trainer profile is assigned to a
   * batch of the course. OWN: caller created the course.
   */
  private async assertLessonAccess(
    lessonId: string,
    actorUserId: string,
    permissionCode: string,
  ): Promise<{ courseId: string }> {
    const lesson = await this.lessonRepository.findOne({
      where: { id: lessonId },
      relations: {
        module: {
          course: true,
        },
      },
    });

    if (!lesson) {
      throw new NotFoundException('Lesson not found.');
    }

    const courseId = lesson.module.course.id;

    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      permissionCode,
    );

    if (scope === DataScope.ALL) {
      return { courseId };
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
          'You do not have access to this lesson.',
        );
      }

      return { courseId };
    }

    // OWN scope: course creator.
    const course = await this.courseRepository.findOne({
      where: { id: courseId },
    });

    if (course && course.createdBy === actorUserId) {
      return { courseId };
    }

    throw new ForbiddenException(
      'You do not have access to this lesson.',
    );
  }

  async upload(
    lessonId: string,
    file: Express.Multer.File,
    title: string,
    description: string | undefined,
    displayOrder: number,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const lessonRepository = manager.getRepository(Lesson);
        const materialRepository = manager.getRepository(LearningMaterial);

        const lesson = await lessonRepository.findOne({
          where: { id: lessonId },
          relations: {
            module: true,
          },
        });

        if (!lesson) {
          throw new NotFoundException('Lesson not found.');
        }

        await this.assertMaterialAccess(
          lessonId,
          actorUserId,
          'lms.material.create',
        );

        validateLearningMaterialFile(file, this.configService);

        const materialType = this.resolveMaterialType(file.mimetype);

        const storageKey = `lms/lessons/${lessonId}/${randomUUID()}`;

        await this.storageService.upload(storageKey, file);

        const material = materialRepository.create({
          lessonId,
          title,
          description: description ?? null,
          materialType,
          storageKey,
          originalFilename: file.originalname,
          mimeType: file.mimetype,
          fileSizeBytes: String(file.size),
          displayOrder,
          isDownloadable: true,
          createdBy: actorUserId,
        });

        const saved = await materialRepository.save(material);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'MATERIAL_CREATED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: saved.id,
            description: `Uploaded learning material: ${saved.title}`,
            newValues: snapshotMaterial(saved),
            ...requestInfo,
          },
          manager,
        );

        await this.notifyBatchStudents(
          manager,
          lesson.module.courseId,
          LmsNotificationType.LMS_MATERIAL_UPLOADED,
          'New learning material uploaded',
          `A new material "${saved.title}" is available in lesson "${lesson.title}".`,
          {
            courseId: lesson.module.courseId,
            moduleId: lesson.moduleId,
            lessonId,
            materialId: saved.id,
          },
        );

        return {
          message: 'Learning material uploaded successfully.',
          data: saved,
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'A material already uses this display order.',
        );
      }

      throw error;
    }
  }

  async createLink(
    lessonId: string,
    dto: CreateLearningMaterialLinkDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const lessonRepository = manager.getRepository(Lesson);
        const materialRepository = manager.getRepository(LearningMaterial);

        const lesson = await lessonRepository.findOne({
          where: { id: lessonId },
          relations: {
            module: true,
          },
        });

        if (!lesson) {
          throw new NotFoundException('Lesson not found.');
        }

        await this.assertMaterialAccess(
          lessonId,
          actorUserId,
          'lms.material.create',
        );

        const material = materialRepository.create({
          lessonId,
          title: dto.title,
          description: dto.description ?? null,
          materialType: LearningMaterialType.LINK,
          externalUrl: dto.externalUrl,
          displayOrder: dto.displayOrder ?? 1,
          isDownloadable: dto.isDownloadable ?? false,
          createdBy: actorUserId,
        });

        const saved = await materialRepository.save(material);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'MATERIAL_CREATED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: saved.id,
            description: `Created learning link: ${saved.title}`,
            newValues: snapshotMaterial(saved),
            ...requestInfo,
          },
          manager,
        );

        await this.notifyBatchStudents(
          manager,
          lesson.module.courseId,
          LmsNotificationType.LMS_MATERIAL_UPLOADED,
          'New learning material uploaded',
          `A new material "${saved.title}" is available in lesson "${lesson.title}".`,
          {
            courseId: lesson.module.courseId,
            moduleId: lesson.moduleId,
            lessonId,
            materialId: saved.id,
          },
        );

        return {
          message: 'Learning link created successfully.',
          data: saved,
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'A material already uses this display order.',
        );
      }

      throw error;
    }
  }

  async findAll(
    lessonId: string,
    actorUserId: string,
  ) {
    const lesson = await this.lessonRepository.findOne({
      where: { id: lessonId },
    });

    if (!lesson) {
      throw new NotFoundException('Lesson not found.');
    }

        await this.assertLessonAccess(
          lessonId,
          actorUserId,
          'lms.material.create',
        );

    const materials = await this.materialRepository.find({
      where: { lessonId },
      order: {
        displayOrder: 'ASC',
      },
    });

    return {
      data: materials,
    };
  }

  async update(
    id: string,
    dto: UpdateLearningMaterialDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const materialRepository = manager.getRepository(LearningMaterial);

        const material = await materialRepository.findOne({
          where: { id },
        });

        if (!material) {
          throw new NotFoundException(
            'Learning material not found.',
          );
        }

        await this.assertMaterialAccess(
          id,
          actorUserId,
          'lms.material.update',
        );

        const oldValues = snapshotMaterial(material);

        Object.assign(material, pickDefinedFields(dto));

        const saved = await materialRepository.save(material);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'MATERIAL_UPDATED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: id,
            description: `Updated learning material: ${saved.title}`,
            oldValues,
            newValues: snapshotMaterial(saved),
            ...requestInfo,
          },
          manager,
        );

        return {
          message: 'Learning material updated successfully.',
          data: saved,
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'A material already uses this display order.',
        );
      }

      throw error;
    }
  }

  async getDownloadUrl(
    id: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    const { material, courseId, isStudentAccess } =
      await this.assertMaterialAccess(
        id,
        actorUserId,
        'lms.material.download',
      );

    if (material.materialType === LearningMaterialType.LINK) {
      if (!material.externalUrl) {
        throw new BadRequestException(
          'External link is unavailable.',
        );
      }

      return {
        data: {
          url: material.externalUrl,
        },
      };
    }

    if (!material.storageKey) {
      throw new BadRequestException(
        'Stored file is unavailable.',
      );
    }

    if (!material.isDownloadable) {
      throw new BadRequestException(
        'Downloading this material is disabled.',
      );
    }

    // For student access, verify batch lesson availability.
    if (isStudentAccess) {
      const lesson = material.lesson;

      const availability =
        await this.batchLessonAvailabilityRepository.findOne({
          where: {
            lessonId: lesson.id,
          },
        });

      if (
        availability &&
        (!availability.isAvailable ||
          (availability.releaseAt &&
            availability.releaseAt > new Date()))
      ) {
        throw new ForbiddenException(
          'This material is not available for your batch yet.',
        );
      }
    }

    const filename =
      material.originalFilename || 'learning-material';

    const url = await this.storageService.getDownloadUrl(
      material.storageKey,
      filename,
    );

    await this.auditLogsService.record(
      {
        actorUserId,
        action: 'MATERIAL_DOWNLOADED',
        entityType: AUDIT_ENTITY_TYPE,
        entityId: id,
        description: `Generated download URL for learning material: ${material.title}`,
        newValues: {
          courseId,
          materialId: id,
          materialType: material.materialType,
        },
        ...requestInfo,
      },
    );

    return {
      data: { url },
    };
  }

  private resolveMaterialType(
    mimeType: string,
  ): LearningMaterialType {
    if (mimeType === 'application/pdf') {
      return LearningMaterialType.PDF;
    }

    if (
      mimeType === 'application/msword' ||
      mimeType ===
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ) {
      return LearningMaterialType.DOCUMENT;
    }

    if (
      mimeType === 'application/vnd.ms-powerpoint' ||
      mimeType ===
        'application/vnd.openxmlformats-officedocument.presentationml.presentation'
    ) {
      return LearningMaterialType.PRESENTATION;
    }

    if (mimeType.startsWith('image/')) {
      return LearningMaterialType.IMAGE;
    }

    if (mimeType.startsWith('video/')) {
      return LearningMaterialType.VIDEO;
    }

    if (mimeType.startsWith('audio/')) {
      return LearningMaterialType.AUDIO;
    }

    return LearningMaterialType.OTHER;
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
          entityType: 'LearningMaterial',
          metadata,
        },
        manager,
      );
    }
  }
}
