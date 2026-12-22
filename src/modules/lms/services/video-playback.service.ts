import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { LessonVideo } from '../entities/lesson-video.entity.js';
import { Course } from '../../courses/entities/course.entity.js';
import { BatchTrainer } from '../../batches/entities/batch-trainer.entity.js';
import { VideoProcessingStatus } from '../enums/video-processing-status.enum.js';
import { StudentLmsAccess } from '../entities/student-lms-access.entity.js';
import { Enrollment } from '../../enrollments/entities/enrollment.entity.js';
import { Student } from '../../students/entities/student.entity.js';
import { StudentLmsAccessStatus } from '../enums/student-lms-access-status.enum.js';
import { BatchLessonAvailability } from '../entities/batch-lesson-availability.entity.js';
import { AuditLogsService } from '../../audit-logs/audit-logs.service.js';
import { DataScopeService } from '../../permissions/data-scope.service.js';
import { DataScope } from '../../permissions/enums/data-scope.enum.js';
import type { AuditRequestInfo } from '../../../common/request-info.js';

import { R2VideoStorageService } from '../storage/r2-video-storage.service.js';

/**
 * Video playback service.
 *
 * Handles authorized short-lived playback URL generation for students and
 * staff. For student access, verifies enrollment, active LMS access, and
 * batch lesson availability before issuing a signed R2 URL.
 */
@Injectable()
export class VideoPlaybackService {
  constructor(
    @InjectRepository(LessonVideo)
    private readonly videoRepository: Repository<LessonVideo>,

    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,

    @InjectRepository(BatchTrainer)
    private readonly batchTrainerRepository: Repository<BatchTrainer>,

    @InjectRepository(StudentLmsAccess)
    private readonly studentLmsAccessRepository: Repository<StudentLmsAccess>,

    @InjectRepository(Enrollment)
    private readonly enrollmentRepository: Repository<Enrollment>,

    @InjectRepository(Student)
    private readonly studentRepository: Repository<Student>,

    @InjectRepository(BatchLessonAvailability)
    private readonly batchLessonAvailabilityRepository: Repository<
      BatchLessonAvailability
    >,

    private readonly storageService: R2VideoStorageService,

    private readonly dataScopeService: DataScopeService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async getPlaybackUrl(
    videoId: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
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
      'lms.video.playback',
    );

    let isStudentAccess = false;

    if (scope === DataScope.ALL) {
      // unrestricted
    } else if (scope === DataScope.ASSIGNED) {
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
    } else {
      // OWN: course creator OR student with active enrollment + LMS access
      const course = await this.courseRepository.findOne({
        where: { id: courseId },
      });

      if (course && course.createdBy === actorUserId) {
        // course creator
      } else {
        const student = await this.studentRepository.findOne({
          where: { user: { id: actorUserId } },
        });

        if (!student) {
          throw new ForbiddenException(
            'You do not have access to this video.',
          );
        }

        const enrollment = await this.enrollmentRepository.findOne({
          where: {
            studentId: student.id,
            batch: { courseId },
          },
        });

        if (!enrollment) {
          throw new ForbiddenException(
            'You do not have access to this video.',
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

        isStudentAccess = true;
      }
    }

    if (
      video.processingStatus !== VideoProcessingStatus.READY ||
      !video.isActive
    ) {
      throw new BadRequestException(
        'This video is not available for playback.',
      );
    }

    // For student access, verify batch lesson availability.
    if (isStudentAccess) {
      const availability =
        await this.batchLessonAvailabilityRepository.findOne({
          where: {
            lessonId: video.lessonId,
          },
        });

      if (
        availability &&
        (!availability.isAvailable ||
          (availability.releaseAt &&
            availability.releaseAt > new Date()))
      ) {
        throw new ForbiddenException(
          'This video is not available for your batch yet.',
        );
      }
    }

    if (!video.storageKey) {
      throw new BadRequestException(
        'Stored video is unavailable.',
      );
    }

    const url = await this.storageService.createPlaybackUrl(
      video.storageKey,
      video.mimeType,
    );

    await this.auditLogsService.record(
      {
        actorUserId,
        action: 'VIDEO_PLAYED',
        entityType: 'LessonVideo',
        entityId: videoId,
        description: `Generated playback URL for lesson video: ${video.originalFilename}`,
        newValues: {
          courseId,
          videoId,
          storageProvider: video.storageProvider,
          isStudentAccess,
        },
        ...requestInfo,
      },
    );

    return {
      data: { url },
    };
  }
}
