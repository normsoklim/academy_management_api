import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';

import { LessonProgress } from '../entities/lesson-progress.entity.js';
import { Lesson } from '../entities/lesson.entity.js';
import { LearningModule } from '../entities/learning-module.entity.js';
import { StudentLmsAccess } from '../entities/student-lms-access.entity.js';
import { Student } from '../../students/entities/student.entity.js';
import { LessonProgressStatus } from '../enums/lesson-progress-status.enum.js';
import { LessonStatus } from '../enums/lesson-status.enum.js';
import { LearningModuleStatus } from '../enums/learning-module-status.enum.js';
import { LessonType } from '../enums/lesson-type.enum.js';
import { StudentLmsAccessStatus } from '../enums/student-lms-access-status.enum.js';
import { LmsAccessValidationService } from './lms-access-validation.service.js';
import { LmsNotificationService } from '../notifications/services/lms-notification.service.js';
import { LmsNotificationType } from '../notifications/enums/lms-notification-type.enum.js';
import { VideoHeartbeatDto } from '../dto/progress/video-heartbeat.dto.js';

const VIDEO_COMPLETION_THRESHOLD_PERCENT = 90;

@Injectable()
export class LearningProgressService {
  constructor(
    @InjectRepository(LessonProgress)
    private readonly progressRepository: Repository<LessonProgress>,

    @InjectRepository(Lesson)
    private readonly lessonRepository: Repository<Lesson>,

    @InjectRepository(LearningModule)
    private readonly moduleRepository: Repository<LearningModule>,

    @InjectRepository(StudentLmsAccess)
    private readonly accessRepository: Repository<StudentLmsAccess>,

    @InjectRepository(Student)
    private readonly studentRepository: Repository<Student>,

    private readonly lmsAccessValidationService: LmsAccessValidationService,
    private readonly lmsNotificationService: LmsNotificationService,
  ) {}

  private async resolveStudentId(userId: string): Promise<string> {
    const student = await this.studentRepository.findOne({
      where: { user: { id: userId } },
    });

    if (!student) {
      throw new NotFoundException('Student profile not found.');
    }

    return student.id;
  }

  async startLesson(
    lessonId: string,
    userId: string,
  ) {
    const studentId = await this.resolveStudentId(userId);

    const access =
      await this.lmsAccessValidationService.validateStudentLessonAccess(
        studentId,
        lessonId,
      );

    let progress = await this.progressRepository.findOne({
      where: {
        studentLmsAccessId: access.id,
        lessonId,
      },
    });

    const now = new Date();

    if (!progress) {
      progress = this.progressRepository.create({
        studentLmsAccessId: access.id,
        lessonId,
        status: LessonProgressStatus.IN_PROGRESS,
        progressPercent: '0.00',
        startedAt: now,
        lastAccessedAt: now,
        videoWatchedSeconds: 0,
        lastVideoPositionSeconds: 0,
      });
    } else {
      if (progress.status === LessonProgressStatus.NOT_STARTED) {
        progress.status = LessonProgressStatus.IN_PROGRESS;
        progress.startedAt ??= now;
      }

      if (progress.status !== LessonProgressStatus.COMPLETED) {
        progress.lastAccessedAt = now;
      }
    }

    return this.progressRepository.save(progress);
  }

  async completeTextLesson(
    lessonId: string,
    userId: string,
  ) {
    const studentId = await this.resolveStudentId(userId);

    const access =
      await this.lmsAccessValidationService.validateStudentLessonAccess(
        studentId,
        lessonId,
      );

    const lesson = await this.lessonRepository.findOne({
      where: { id: lessonId },
      relations: {
        module: true,
      },
    });

    if (!lesson) {
      throw new NotFoundException('Lesson not found.');
    }

    if (lesson.lessonType !== LessonType.TEXT) {
      throw new BadRequestException(
        'This lesson cannot be completed using manual text completion.',
      );
    }

    let progress = await this.progressRepository.findOne({
      where: {
        studentLmsAccessId: access.id,
        lessonId,
      },
    });

    const now = new Date();

    if (!progress) {
      progress = this.progressRepository.create({
        studentLmsAccessId: access.id,
        lessonId,
        status: LessonProgressStatus.COMPLETED,
        progressPercent: '100.00',
        startedAt: now,
        completedAt: now,
        lastAccessedAt: now,
        videoWatchedSeconds: 0,
        lastVideoPositionSeconds: 0,
      });
    } else {
      progress.status = LessonProgressStatus.COMPLETED;
      progress.progressPercent = '100.00';
      progress.startedAt ??= now;
      progress.completedAt ??= now;
      progress.lastAccessedAt = now;
    }

    const saved = await this.progressRepository.save(progress);

    await this.lmsNotificationService.publish({
      recipientId: access.student.userId ?? access.studentId,
      type: LmsNotificationType.LMS_LEARNING_MILESTONE,
      title: 'Lesson completed',
      message: `You completed the lesson "${lesson.title}".`,
      entityType: 'LessonProgress',
      entityId: saved.id,
      metadata: {
        lessonId,
        moduleId: lesson.moduleId,
        courseId: lesson.module.courseId,
        studentId: access.studentId,
      },
    });

    return saved;
  }

  async updateVideoProgress(
    videoId: string,
    userId: string,
    dto: VideoHeartbeatDto,
  ) {
    const studentId = await this.resolveStudentId(userId);

    const video = await this.lessonRepository.findOne({
      where: { id: videoId },
      relations: {
        module: true,
      },
    });

    if (!video) {
      throw new NotFoundException('Video not found.');
    }

    if (video.lessonType !== LessonType.VIDEO) {
      throw new BadRequestException(
        'This lesson is not a video lesson.',
      );
    }

    const access =
      await this.lmsAccessValidationService.validateStudentLessonAccess(
        studentId,
        videoId,
      );

    const now = new Date();
    const positionSeconds = Math.max(0, dto.positionSeconds);
    const durationSeconds = Math.max(0, dto.durationSeconds);

    if (durationSeconds > 0 && positionSeconds > durationSeconds) {
      throw new BadRequestException(
        'Playback position cannot exceed video duration.',
      );
    }

    let progress = await this.progressRepository.findOne({
      where: {
        studentLmsAccessId: access.id,
        lessonId: videoId,
      },
    });

    if (!progress) {
      progress = this.progressRepository.create({
        studentLmsAccessId: access.id,
        lessonId: videoId,
        status: LessonProgressStatus.IN_PROGRESS,
        progressPercent: '0.00',
        startedAt: now,
        lastAccessedAt: now,
        videoWatchedSeconds: 0,
        videoDurationSeconds: durationSeconds,
        lastVideoPositionSeconds: 0,
      });
    } else {
      if (progress.status === LessonProgressStatus.NOT_STARTED) {
        progress.status = LessonProgressStatus.IN_PROGRESS;
        progress.startedAt ??= now;
      }

      progress.lastAccessedAt = now;

      if (durationSeconds > 0) {
        progress.videoDurationSeconds = durationSeconds;
      }

      if (positionSeconds > progress.lastVideoPositionSeconds) {
        progress.lastVideoPositionSeconds = positionSeconds;
      }

      if (
        progress.videoDurationSeconds &&
        positionSeconds > progress.videoWatchedSeconds
      ) {
        progress.videoWatchedSeconds = Math.min(
          positionSeconds,
          progress.videoDurationSeconds,
        );
      }
    }

    const saved = await this.progressRepository.save(progress);

    const progressPercent = this.calculateVideoProgressPercent(saved);

    if (
      progressPercent >= VIDEO_COMPLETION_THRESHOLD_PERCENT &&
      saved.status !== LessonProgressStatus.COMPLETED
    ) {
      saved.status = LessonProgressStatus.COMPLETED;
      saved.progressPercent = '100.00';
      saved.completedAt ??= now;

      const completed = await this.progressRepository.save(saved);

      await this.lmsNotificationService.publish({
        recipientId: access.student.userId ?? access.studentId,
        type: LmsNotificationType.LMS_LEARNING_MILESTONE,
        title: 'Video lesson completed',
        message: `You completed the video lesson "${video.title}".`,
        entityType: 'LessonProgress',
        entityId: completed.id,
        metadata: {
          lessonId: videoId,
          moduleId: video.moduleId,
          courseId: video.module.courseId,
          studentId: access.studentId,
        },
      });

      return completed;
    }

    saved.progressPercent = String(progressPercent.toFixed(2));

    return this.progressRepository.save(saved);
  }

  private calculateVideoProgressPercent(
    progress: LessonProgress,
  ): number {
    if (
      !progress.videoDurationSeconds ||
      progress.videoDurationSeconds <= 0
    ) {
      return 0;
    }

    return (
      (progress.videoWatchedSeconds / progress.videoDurationSeconds) *
      100
    );
  }

  async getStudentLessonProgress(
    lessonId: string,
    userId: string,
  ) {
    const studentId = await this.resolveStudentId(userId);

    const access =
      await this.lmsAccessValidationService.validateStudentLessonAccess(
        studentId,
        lessonId,
      );

    const progress = await this.progressRepository.findOne({
      where: {
        studentLmsAccessId: access.id,
        lessonId,
      },
    });

    if (!progress) {
      return {
        data: {
          lessonId,
          status: LessonProgressStatus.NOT_STARTED,
          progressPercent: 0,
        },
      };
    }

    return {
      data: {
        id: progress.id,
        lessonId,
        status: progress.status,
        progressPercent: Number(progress.progressPercent),
        videoWatchedSeconds: progress.videoWatchedSeconds,
        videoDurationSeconds: progress.videoDurationSeconds,
        lastVideoPositionSeconds: progress.lastVideoPositionSeconds,
        startedAt: progress.startedAt,
        completedAt: progress.completedAt,
        lastAccessedAt: progress.lastAccessedAt,
      },
    };
  }

  async getModuleProgress(
    moduleId: string,
    userId: string,
  ) {
    const studentId = await this.resolveStudentId(userId);

    const module = await this.moduleRepository.findOne({
      where: {
        id: moduleId,
        status: LearningModuleStatus.PUBLISHED,
      },
      relations: {
        course: true,
      },
    });

    if (!module) {
      throw new NotFoundException('Module not found.');
    }

    const access =
      await this.lmsAccessValidationService.validateStudentCourseAccess(
        studentId,
        module.course.id,
      );

    if (!access) {
      throw new ForbiddenException(
        'You do not have active LMS access for this course.',
      );
    }

    const lessons = await this.lessonRepository.find({
      where: {
        moduleId,
        status: LessonStatus.PUBLISHED,
        isRequired: true,
      },
    });

    const totalLessons = lessons.length;

    if (totalLessons === 0) {
      return {
        data: {
          moduleId,
          totalRequiredLessons: 0,
          completedLessons: 0,
          progressPercent: 0,
        },
      };
    }

    const progressRecords = await this.progressRepository.find({
      where: {
        studentLmsAccessId: access.id,
        status: LessonProgressStatus.COMPLETED,
      },
      relations: {
        lesson: true,
      },
    });

    const completedLessonIds = new Set(
      progressRecords
        .filter(
          (item) =>
            item.lesson &&
            item.lesson.moduleId === moduleId &&
            item.lesson.isRequired &&
            item.lesson.status === LessonStatus.PUBLISHED,
        )
        .map((item) => item.lessonId),
    );

    const completedLessons = lessons.filter((lesson) =>
      completedLessonIds.has(lesson.id),
    ).length;

    return {
      data: {
        moduleId,
        totalRequiredLessons: totalLessons,
        completedLessons,
        progressPercent: Number(
          ((completedLessons / totalLessons) * 100).toFixed(2),
        ),
      },
    };
  }

  async getCourseProgress(
    courseId: string,
    userId: string,
  ) {
    const studentId = await this.resolveStudentId(userId);

    const access =
      await this.lmsAccessValidationService.validateStudentCourseAccess(
        studentId,
        courseId,
      );

    if (!access) {
      throw new ForbiddenException(
        'You do not have active LMS access for this course.',
      );
    }

    const lessons = await this.lessonRepository
      .createQueryBuilder('lesson')
      .innerJoin('lesson.module', 'module')
      .where('module.course_id = :courseId', { courseId })
      .andWhere('module.status = :moduleStatus', {
        moduleStatus: LearningModuleStatus.PUBLISHED,
      })
      .andWhere('lesson.status = :lessonStatus', {
        lessonStatus: LessonStatus.PUBLISHED,
      })
      .andWhere('lesson.is_required = true')
      .getMany();

    const totalLessons = lessons.length;
    const lessonIds = lessons.map((lesson) => lesson.id);

    let completedCount = 0;

    if (lessonIds.length > 0) {
      completedCount = await this.progressRepository
        .createQueryBuilder('progress')
        .innerJoin('progress.lesson', 'lesson')
        .where(
          'progress.student_lms_access_id = :accessId',
          { accessId: access.id },
        )
        .andWhere('lesson.id IN (:...lessonIds)', { lessonIds })
        .andWhere('progress.status = :completed', {
          completed: LessonProgressStatus.COMPLETED,
        })
        .getCount();
    }

    const progressPercent = totalLessons
      ? Number(((completedCount / totalLessons) * 100).toFixed(2))
      : 0;

    return {
      data: {
        courseId,
        totalRequiredLessons: totalLessons,
        completedLessons: completedCount,
        remainingLessons: totalLessons - completedCount,
        progressPercent,
      },
    };
  }

  async getStudentProgressOverview(userId: string) {
    const studentId = await this.resolveStudentId(userId);

    const accesses = await this.accessRepository.find({
      where: {
        studentId,
        status: StudentLmsAccessStatus.ACTIVE,
      },
      relations: {
        enrollment: {
          batch: {
            course: true,
          },
        },
        batch: {
          course: true,
        },
      },
    });

    const now = new Date();

    const validAccesses = accesses.filter((access) => {
      if (
        access.accessUntil &&
        access.accessUntil <= now
      ) {
        return false;
      }

      return true;
    });

    const courseProgress = await Promise.all(
      validAccesses.map(async (access) => {
        const courseId = access.batch.course.id;

        return this.getCourseProgress(courseId, userId).then((result) => {
          const data = result.data as {
            courseId: string;
            totalRequiredLessons: number;
            completedLessons: number;
            remainingLessons: number;
            progressPercent: number;
          };

          return {
            courseId: data.courseId,
            courseName: access.batch.course.title,
            batchName: access.batch.name,
            batchCode: access.batch.batchCode,
            totalRequiredLessons: data.totalRequiredLessons,
            completedLessons: data.completedLessons,
            remainingLessons: data.remainingLessons,
            progressPercent: data.progressPercent,
            lastAccessedAt: access.updatedAt,
          };
        });
      }),
    );

    return {
      data: {
        studentId,
        courses: courseProgress,
      },
    };
  }
}
