import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { Course } from '../../courses/entities/course.entity.js';
import { Batch } from '../../batches/entities/batch.entity.js';
import { BatchTrainer } from '../../batches/entities/batch-trainer.entity.js';
import { StudentLmsAccess } from '../entities/student-lms-access.entity.js';
import { DataScopeService } from '../../permissions/data-scope.service.js';
import { DataScope } from '../../permissions/enums/data-scope.enum.js';

@Injectable()
export class LmsAuthorizationService {
  constructor(
    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,

    @InjectRepository(Batch)
    private readonly batchRepository: Repository<Batch>,

    @InjectRepository(BatchTrainer)
    private readonly batchTrainerRepository: Repository<BatchTrainer>,

    @InjectRepository(StudentLmsAccess)
    private readonly studentLmsAccessRepository: Repository<StudentLmsAccess>,

    private readonly dataScopeService: DataScopeService,
  ) {}

  /**
   * Checks whether the user can manage a course.
   *
   * ALL: unrestricted.
   * ASSIGNED: caller's trainer profile is assigned to a batch of the course.
   * OWN: caller created the course.
   */
  async canManageCourse(
    userId: string,
    courseId: string,
  ): Promise<boolean> {
    const scope = await this.dataScopeService.getEffectiveScope(
      userId,
      'lms.module.update',
    );

    if (!scope) {
      return false;
    }

    if (scope === DataScope.ALL) {
      return true;
    }

    const course = await this.courseRepository.findOne({
      where: { id: courseId },
    });

    if (!course) {
      throw new NotFoundException('Course not found.');
    }

    if (scope === DataScope.OWN) {
      return course.createdBy === userId;
    }

    // ASSIGNED: trainer assigned to a batch of the course
    const assigned = await this.batchTrainerRepository.findOne({
      where: {
        batch: { courseId },
        trainer: { user: { id: userId } },
      },
    });

    return !!assigned;
  }

  /**
   * Checks whether the user can manage a batch.
   *
   * ALL: unrestricted.
   * ASSIGNED: caller's trainer profile is assigned to the batch.
   * OWN: caller created the batch's course.
   */
  async canManageBatch(userId: string, batchId: string): Promise<boolean> {
    const scope = await this.dataScopeService.getEffectiveScope(
      userId,
      'lms.module.update',
    );

    if (!scope) {
      return false;
    }

    if (scope === DataScope.ALL) {
      return true;
    }

    const batch = await this.batchRepository.findOne({
      where: { id: batchId },
      relations: {
        course: true,
      },
    });

    if (!batch) {
      throw new NotFoundException('Batch not found.');
    }

    if (scope === DataScope.OWN) {
      return batch.course.createdBy === userId;
    }

    // ASSIGNED: trainer assigned to the batch
    const assigned = await this.batchTrainerRepository.findOne({
      where: {
        batch: { id: batchId },
        trainer: { user: { id: userId } },
      },
    });

    return !!assigned;
  }

  /**
   * Checks whether the user can access a student's learning progress.
   *
   * ALL: unrestricted.
   * ASSIGNED: caller's trainer profile is assigned to the batch.
   * OWN: caller is the student themselves, or created the course.
   */
  async canAccessStudentProgress(
    userId: string,
    studentId: string,
    batchId: string,
  ): Promise<boolean> {
    const scope = await this.dataScopeService.getEffectiveScope(
      userId,
      'lms.progress.read',
    );

    if (!scope) {
      return false;
    }

    if (scope === DataScope.ALL) {
      return true;
    }

    const batch = await this.batchRepository.findOne({
      where: { id: batchId },
      relations: {
        course: true,
      },
    });

    if (!batch) {
      throw new NotFoundException('Batch not found.');
    }

    if (scope === DataScope.ASSIGNED) {
      const assigned = await this.batchTrainerRepository.findOne({
        where: {
          batch: { id: batchId },
          trainer: { user: { id: userId } },
        },
      });

      return !!assigned;
    }

    // OWN: student accessing their own progress, or course creator
    const studentLmsAccess =
      await this.studentLmsAccessRepository.findOne({
        where: {
          studentId,
          batchId,
        },
      });

    if (studentLmsAccess && studentLmsAccess.studentId === userId) {
      return true;
    }

    return batch.course.createdBy === userId;
  }

  /**
   * Enforces course management access, throwing ForbiddenException if denied.
   */
  async requireCourseAccess(
    userId: string,
    courseId: string,
  ): Promise<void> {
    const allowed = await this.canManageCourse(userId, courseId);

    if (!allowed) {
      throw new ForbiddenException(
        'You do not have access to manage this course.',
      );
    }
  }

  /**
   * Enforces batch management access, throwing ForbiddenException if denied.
   */
  async requireBatchAccess(
    userId: string,
    batchId: string,
  ): Promise<void> {
    const allowed = await this.canManageBatch(userId, batchId);

    if (!allowed) {
      throw new ForbiddenException(
        'You do not have access to manage this batch.',
      );
    }
  }

  /**
   * Enforces student progress access, throwing ForbiddenException if denied.
   */
  async requireStudentProgressAccess(
    userId: string,
    studentId: string,
    batchId: string,
  ): Promise<void> {
    const allowed = await this.canAccessStudentProgress(
      userId,
      studentId,
      batchId,
    );

    if (!allowed) {
      throw new ForbiddenException(
        'You do not have access to this student progress.',
      );
    }
  }

  /**
   * Gets the user's role-based scope for a specific LMS permission.
   */
  async getLmsScope(
    userId: string,
    permissionCode: string,
  ): Promise<DataScope | null> {
    return this.dataScopeService.getEffectiveScope(userId, permissionCode);
  }
}
