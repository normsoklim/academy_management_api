import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { StudentLmsAccess } from '../entities/student-lms-access.entity.js';
import { Lesson } from '../entities/lesson.entity.js';
import { StudentLmsAccessStatus } from '../enums/student-lms-access-status.enum.js';
import { LessonStatus } from '../enums/lesson-status.enum.js';
import { LearningModuleStatus } from '../enums/learning-module-status.enum.js';
import { BatchLearningSetting } from '../entities/batch-learning-setting.entity.js';
import { BatchLearningStatus } from '../enums/batch-learning-status.enum.js';
import { BatchLessonAvailability } from '../entities/batch-lesson-availability.entity.js';

@Injectable()
export class LmsAccessValidationService {
  constructor(
    @InjectRepository(StudentLmsAccess)
    private readonly accessRepository: Repository<StudentLmsAccess>,

    @InjectRepository(Lesson)
    private readonly lessonRepository: Repository<Lesson>,

    @InjectRepository(BatchLearningSetting)
    private readonly batchLearningSettingRepository: Repository<BatchLearningSetting>,

    @InjectRepository(BatchLessonAvailability)
    private readonly batchLessonAvailabilityRepository: Repository<
      BatchLessonAvailability
    >,
  ) {}

  /**
   * Centralized validation for student access to a lesson.
   *
   * Verifies:
   * 1. Lesson exists and is published
   * 2. Parent module is published
   * 3. Student has ACTIVE LMS access for a batch of the course
   * 4. Access has not expired
   * 5. Batch learning settings are active
   * 6. Batch lesson availability allows access (release time passed)
   *
   * Returns the valid access record if all checks pass.
   */
  async validateStudentLessonAccess(
    studentId: string,
    lessonId: string,
  ): Promise<StudentLmsAccess> {
    const lesson = await this.lessonRepository.findOne({
      where: { id: lessonId },
      relations: {
        module: {
          course: true,
        },
      },
    });

    if (!lesson || !lesson.module) {
      throw new NotFoundException('Lesson not found.');
    }

    if (lesson.status !== LessonStatus.PUBLISHED) {
      throw new ForbiddenException(
        'This lesson is not published.',
      );
    }

    if (
      lesson.module.status !== LearningModuleStatus.PUBLISHED
    ) {
      throw new ForbiddenException(
        'The parent module is not published.',
      );
    }

    const now = new Date();

    const accesses = await this.accessRepository.find({
      where: {
        studentId,
        batch: {
          course: { id: lesson.module.course.id },
        },
        status: StudentLmsAccessStatus.ACTIVE,
      },
      relations: {
        enrollment: true,
        batch: true,
      },
    });

    const validAccess = accesses.find((access) => {
      if (
        access.accessUntil &&
        access.accessUntil <= now
      ) {
        return false;
      }

      return true;
    });

    if (!validAccess) {
      throw new ForbiddenException(
        'You do not have active LMS access for this lesson.',
      );
    }

    // Verify batch learning settings are active.
    const learningSetting =
      await this.batchLearningSettingRepository.findOne({
        where: { batchId: validAccess.batchId },
      });

    if (
      learningSetting &&
      learningSetting.status !== BatchLearningStatus.ACTIVE
    ) {
      throw new ForbiddenException(
        'Batch LMS settings are not active.',
      );
    }

    // Verify batch access window.
    if (
      learningSetting?.accessStartAt &&
      learningSetting.accessStartAt > now
    ) {
      throw new ForbiddenException(
        'Batch LMS access has not started yet.',
      );
    }

    if (
      learningSetting?.accessEndAt &&
      learningSetting.accessEndAt <= now
    ) {
      throw new ForbiddenException(
        'Batch LMS access has ended.',
      );
    }

    // Verify batch lesson availability.
    const availability =
      await this.batchLessonAvailabilityRepository.findOne({
        where: {
          batchId: validAccess.batchId,
          lessonId,
        },
      });

    if (
      availability &&
      (!availability.isAvailable ||
        (availability.releaseAt &&
          availability.releaseAt > now))
    ) {
      throw new ForbiddenException(
        'This lesson is not available for your batch yet.',
      );
    }

    return validAccess;
  }

  /**
   * Validates that a student has active LMS access for a course.
   * Used for module and material listing.
   */
  async validateStudentCourseAccess(
    studentId: string,
    courseId: string,
  ): Promise<StudentLmsAccess | null> {
    const now = new Date();

    const accesses = await this.accessRepository.find({
      where: {
        studentId,
        batch: {
          course: { id: courseId },
        },
        status: StudentLmsAccessStatus.ACTIVE,
      },
      relations: {
        batch: true,
      },
    });

    const validAccess = accesses.find((access) => {
      if (
        access.accessUntil &&
        access.accessUntil <= now
      ) {
        return false;
      }

      return true;
    });

    return validAccess ?? null;
  }
}
