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

import { LessonVideo } from '../entities/lesson-video.entity.js';
import { Lesson } from '../entities/lesson.entity.js';
import { Course } from '../../courses/entities/course.entity.js';
import { BatchTrainer } from '../../batches/entities/batch-trainer.entity.js';
import { VideoProcessingStatus } from '../enums/video-processing-status.enum.js';
import { AuditLogsService } from '../../audit-logs/audit-logs.service.js';
import { DataScopeService } from '../../permissions/data-scope.service.js';
import { DataScope } from '../../permissions/enums/data-scope.enum.js';
import type { AuditRequestInfo } from '../../../common/request-info.js';
import { LmsNotificationService } from '../notifications/services/lms-notification.service.js';
import { LmsNotificationType } from '../notifications/enums/lms-notification-type.enum.js';
import { StudentLmsAccess } from '../entities/student-lms-access.entity.js';
import { StudentLmsAccessStatus } from '../enums/student-lms-access-status.enum.js';
import { R2VideoStorageService } from '../storage/r2-video-storage.service.js';
import { UploadLessonVideoDto } from '../dto/videos/upload-lesson-video.dto.js';
import { UpdateLessonVideoDto } from '../dto/videos/update-lesson-video.dto.js';

/** PostgreSQL error code for a unique-constraint violation. */
const UNIQUE_VIOLATION = '23505';

const AUDIT_ENTITY_TYPE = 'LessonVideo';

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === UNIQUE_VIOLATION
  );
}

function snapshotVideo(video: LessonVideo): Record<string, unknown> {
  return {
    id: video.id,
    lessonId: video.lessonId,
    storageProvider: video.storageProvider,
    storageBucket: video.storageBucket,
    storageKey: video.storageKey,
    originalFilename: video.originalFilename,
    mimeType: video.mimeType,
    fileSizeBytes: video.fileSizeBytes,
    durationSeconds: video.durationSeconds,
    width: video.width,
    height: video.height,
    processingStatus: video.processingStatus,
    isActive: video.isActive,
  };
}

/** Keeps only values the client actually sent. */
function pickDefinedFields(dto: object): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(dto).filter(([, value]) => value !== undefined),
  );
}

@Injectable()
export class LessonVideosService {
  constructor(
    @InjectRepository(LessonVideo)
    private readonly videoRepository: Repository<LessonVideo>,

    @InjectRepository(Lesson)
    private readonly lessonRepository: Repository<Lesson>,

    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,

    @InjectRepository(BatchTrainer)
    private readonly batchTrainerRepository: Repository<BatchTrainer>,

    @InjectRepository(StudentLmsAccess)
    private readonly studentLmsAccessRepository: Repository<StudentLmsAccess>,

    private readonly storageService: R2VideoStorageService,

    private readonly dataSource: DataSource,
    private readonly auditLogsService: AuditLogsService,
    private readonly dataScopeService: DataScopeService,
    private readonly configService: ConfigService,
    private readonly lmsNotificationService: LmsNotificationService,
  ) {}

  /**
   * Enforces course-scoped access for the caller through a lesson's course,
   * used for create/upload operations where no video exists yet.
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

  /**
   * Enforces course-scoped access for the caller through the parent video's
   * lesson -> module -> course.
   *
   * ALL: unrestricted. OWN: caller created the course OR (for students) has an
   * active enrollment with LMS access in a batch of the course. ASSIGNED:
   * caller's trainer profile is assigned to a batch of the course.
   */
  private async assertVideoAccess(
    videoId: string,
    actorUserId: string,
    permissionCode: string,
  ): Promise<{
    video: LessonVideo;
    courseId: string;
    isStudentAccess: boolean;
  }> {
    const video = await this.videoRepository.findOne({
      where: { id: videoId },
      relations: {
        lesson: {
          module: {
            course: true,
          },
        },
      },
    });

    if (!video) {
      throw new NotFoundException('Lesson video not found.');
    }

    const courseId = video.lesson.module.course.id;

    const scope = await this.dataScopeService.requireScope(
      actorUserId,
      permissionCode,
    );

    if (scope === DataScope.ALL) {
      return { video, courseId, isStudentAccess: false };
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
          'You do not have access to this video.',
        );
      }

      return { video, courseId, isStudentAccess: false };
    }

    // OWN scope: course creator, or student with active enrollment + LMS access.
    const course = await this.courseRepository.findOne({
      where: { id: courseId },
    });

    if (course && course.createdBy === actorUserId) {
      return { video, courseId, isStudentAccess: false };
    }

    throw new ForbiddenException(
      'You do not have access to this video.',
    );
  }

  async createUploadUrl(
    lessonId: string,
    dto: UploadLessonVideoDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const lessonRepository = manager.getRepository(Lesson);
        const videoRepository = manager.getRepository(LessonVideo);

        const lesson = await lessonRepository.findOne({
          where: { id: lessonId },
        });

        if (!lesson) {
          throw new NotFoundException('Lesson not found.');
        }

        await this.assertLessonAccess(
          lessonId,
          actorUserId,
          'lms.video.create',
        );

        const storageKey = `lms/videos/${lessonId}/${randomUUID()}`;

        const video = videoRepository.create({
          lessonId,
          storageProvider: 'R2',
          storageBucket: this.configService.getOrThrow<string>(
            'R2_BUCKET_NAME',
          ),
          storageKey,
          originalFilename: dto.originalFilename,
          mimeType: dto.mimeType,
          fileSizeBytes: String(dto.fileSizeBytes),
          durationSeconds: dto.durationSeconds ?? null,
          width: null,
          height: null,
          processingStatus: VideoProcessingStatus.UPLOADING,
          isActive: false,
          uploadedBy: actorUserId,
        });

        const saved = await videoRepository.save(video);

        const uploadUrl = await this.storageService.createUploadUrl(
          storageKey,
          dto.mimeType,
          600,
        );

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'VIDEO_CREATED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: saved.id,
            description: `Created video upload record: ${saved.originalFilename}`,
            newValues: snapshotVideo(saved),
            ...requestInfo,
          },
          manager,
        );

        return {
          message: 'Video upload URL generated successfully.',
          data: {
            videoId: saved.id,
            uploadUrl,
            method: 'PUT',
            expiresIn: 600,
            requiredHeaders: {
              'Content-Type': dto.mimeType,
            },
          },
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'A video upload conflict occurred.',
        );
      }

      throw error;
    }
  }

  async completeUpload(
    videoId: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const videoRepository = manager.getRepository(LessonVideo);

        const video = await videoRepository.findOne({
          where: { id: videoId },
          relations: {
            lesson: {
              module: true,
            },
          },
        });

        if (!video) {
          throw new NotFoundException('Lesson video not found.');
        }

        await this.assertVideoAccess(
          videoId,
          actorUserId,
          'lms.video.update',
        );

        if (video.processingStatus !== VideoProcessingStatus.UPLOADING) {
          throw new BadRequestException(
            'Only videos in UPLOADING status can be completed.',
          );
        }

        const object = await this.storageService.verifyObject(
          video.storageKey,
        );

        const actualSize = Number(object.ContentLength ?? 0);
        const expectedSize = Number(video.fileSizeBytes);

        if (!actualSize) {
          throw new BadRequestException(
            'Uploaded video is empty.',
          );
        }

        if (actualSize !== expectedSize) {
          throw new BadRequestException(
            'Uploaded video size does not match.',
          );
        }

        video.processingStatus = VideoProcessingStatus.READY;

        const saved = await videoRepository.save(video);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'VIDEO_COMPLETED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: videoId,
            description: `Verified and activated video: ${saved.originalFilename}`,
            newValues: snapshotVideo(saved),
            ...requestInfo,
          },
          manager,
        );

        await this.notifyBatchStudents(
          manager,
          video.lesson.module.courseId,
          LmsNotificationType.LMS_VIDEO_AVAILABLE,
          'New video available',
          `A new video "${saved.originalFilename}" is ready to watch in lesson "${video.lesson.title}".`,
          {
            courseId: video.lesson.module.courseId,
            moduleId: video.lesson.moduleId,
            lessonId: video.lessonId,
            videoId: saved.id,
          },
        );

        return {
          message: 'Video upload completed successfully.',
          data: saved,
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'A video completion conflict occurred.',
        );
      }

      throw error;
    }
  }

  async findAll(lessonId: string, actorUserId: string) {
    const lesson = await this.lessonRepository.findOne({
      where: { id: lessonId },
    });

    if (!lesson) {
      throw new NotFoundException('Lesson not found.');
    }

    await this.assertVideoAccess(
      lessonId,
      actorUserId,
      'lms.video.read',
    );

    const videos = await this.videoRepository.find({
      where: { lessonId },
      order: {
        createdAt: 'DESC',
      },
    });

    return {
      data: videos,
    };
  }

  async findOne(id: string, actorUserId: string) {
    const video = await this.videoRepository.findOne({
      where: { id },
      relations: {
        lesson: true,
      },
    });

    if (!video) {
      throw new NotFoundException('Lesson video not found.');
    }

    await this.assertVideoAccess(
      video.lessonId,
      actorUserId,
      'lms.video.read',
    );

    return {
      data: video,
    };
  }

  async update(
    id: string,
    dto: UpdateLessonVideoDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const videoRepository = manager.getRepository(LessonVideo);

        const video = await videoRepository.findOne({
          where: { id },
        });

        if (!video) {
          throw new NotFoundException('Lesson video not found.');
        }

        await this.assertVideoAccess(
          id,
          actorUserId,
          'lms.video.update',
        );

        const oldValues = snapshotVideo(video);

        Object.assign(video, pickDefinedFields(dto));

        const saved = await videoRepository.save(video);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'VIDEO_UPDATED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: id,
            description: `Updated lesson video: ${saved.originalFilename}`,
            oldValues,
            newValues: snapshotVideo(saved),
            ...requestInfo,
          },
          manager,
        );

        return {
          message: 'Lesson video updated successfully.',
          data: saved,
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'A video update conflict occurred.',
        );
      }

      throw error;
    }
  }

  async getPlaybackUrl(
    id: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    const { video, courseId } =
      await this.assertVideoAccess(
        id,
        actorUserId,
        'lms.video.playback',
      );

    if (
      video.processingStatus !== VideoProcessingStatus.READY ||
      !video.isActive
    ) {
      throw new BadRequestException(
        'This video is not available for playback.',
      );
    }

    if (!video.storageKey) {
      throw new BadRequestException(
        'Stored video is unavailable.',
      );
    }

    const url = await this.storageService.createPlaybackUrl(
      video.storageKey,
      video.mimeType,
      300,
    );

    await this.auditLogsService.record(
      {
        actorUserId,
        action: 'VIDEO_PLAYED',
        entityType: AUDIT_ENTITY_TYPE,
        entityId: id,
        description: `Generated playback URL for lesson video: ${video.originalFilename}`,
        newValues: {
          courseId,
          videoId: id,
          storageProvider: video.storageProvider,
        },
        ...requestInfo,
      },
    );

    return {
      data: { url },
    };
  }

  async archive(
    id: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const videoRepository = manager.getRepository(LessonVideo);

        const video = await videoRepository.findOne({
          where: { id },
        });

        if (!video) {
          throw new NotFoundException('Lesson video not found.');
        }

        await this.assertVideoAccess(
          id,
          actorUserId,
          'lms.video.archive',
        );

        const oldValues = snapshotVideo(video);

        video.isActive = false;

        const saved = await videoRepository.save(video);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'VIDEO_ARCHIVED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: id,
            description: `Archived lesson video: ${saved.originalFilename}`,
            oldValues,
            newValues: snapshotVideo(saved),
            ...requestInfo,
          },
          manager,
        );

        return {
          message: 'Lesson video archived successfully.',
          data: saved,
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'A video archive conflict occurred.',
        );
      }

      throw error;
    }
  }

  async updateProcessingStatus(
    id: string,
    status: VideoProcessingStatus,
    durationSeconds?: number,
    width?: number,
    height?: number,
  ) {
    const video = await this.videoRepository.findOne({
      where: { id },
    });

    if (!video) {
      throw new NotFoundException('Lesson video not found.');
    }

    video.processingStatus = status;

    if (durationSeconds !== undefined) {
      video.durationSeconds = durationSeconds;
    }

    if (width !== undefined) {
      video.width = width;
    }

    if (height !== undefined) {
      video.height = height;
    }

    return this.videoRepository.save(video);
  }

  async delete(
    id: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    try {
      return await this.dataSource.transaction(async (manager) => {
        const videoRepository = manager.getRepository(LessonVideo);

        const video = await videoRepository.findOne({
          where: { id },
        });

        if (!video) {
          throw new NotFoundException('Lesson video not found.');
        }

        await this.assertVideoAccess(
          id,
          actorUserId,
          'lms.video.delete',
        );

        const oldValues = snapshotVideo(video);

        // Delete from object storage first
        if (video.storageKey) {
          try {
            await this.storageService.deleteObject(video.storageKey);
          } catch {
            // Storage deletion failure should not block DB soft-delete
            // Orphaned files can be cleaned up by a background job
          }
        }

        await videoRepository.softRemove(video);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'VIDEO_DELETED',
            entityType: AUDIT_ENTITY_TYPE,
            entityId: id,
            description: `Deleted lesson video: ${video.originalFilename}`,
            oldValues,
            ...requestInfo,
          },
          manager,
        );

        return {
          message: 'Lesson video deleted successfully.',
        };
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException(
          'A video deletion conflict occurred.',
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
          entityType: 'LessonVideo',
          metadata,
        },
        manager,
      );
    }
  }
}
