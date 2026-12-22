import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { Course } from '../../courses/entities/course.entity.js';
import { Batch } from '../../batches/entities/batch.entity.js';
import { Lesson } from '../entities/lesson.entity.js';
import { LessonProgress } from '../entities/lesson-progress.entity.js';
import { StudentLmsAccess } from '../entities/student-lms-access.entity.js';
import { StudentLmsAccessStatus } from '../enums/student-lms-access-status.enum.js';
import { LessonStatus } from '../enums/lesson-status.enum.js';
import { LearningModuleStatus } from '../enums/learning-module-status.enum.js';
import { LessonProgressStatus } from '../enums/lesson-progress-status.enum.js';

@Injectable()
export class LearningReportsService {
  constructor(
    @InjectRepository(Course)
    private readonly courseRepository: Repository<Course>,

    @InjectRepository(Batch)
    private readonly batchRepository: Repository<Batch>,

    @InjectRepository(Lesson)
    private readonly lessonRepository: Repository<Lesson>,

    @InjectRepository(LessonProgress)
    private readonly progressRepository: Repository<LessonProgress>,

    @InjectRepository(StudentLmsAccess)
    private readonly accessRepository: Repository<StudentLmsAccess>,
  ) {}

  async getStudentProgressReport(
    studentId: string,
    courseId?: string,
    batchId?: string,
  ) {
    const now = new Date();

    const accessQuery = this.accessRepository
      .createQueryBuilder('access')
      .leftJoinAndSelect('access.enrollment', 'enrollment')
      .leftJoinAndSelect('enrollment.student', 'student')
      .leftJoinAndSelect('enrollment.batch', 'batch')
      .leftJoinAndSelect('batch.course', 'course')
      .where('access.studentId = :studentId', { studentId })
      .andWhere('access.status = :status', {
        status: StudentLmsAccessStatus.ACTIVE,
      })
      .andWhere(
        '(access.accessUntil IS NULL OR access.accessUntil > :now)',
        { now },
      );

    if (courseId) {
      accessQuery.andWhere('course.id = :courseId', { courseId });
    }

    if (batchId) {
      accessQuery.andWhere('batch.id = :batchId', { batchId });
    }

    const accesses = await accessQuery.getMany();

    const courseReports = await Promise.all(
      accesses.map(async (access) => {
        const courseId = access.enrollment.batch.course.id;

        const courseProgress = await this.getCourseProgressAggregated(
          courseId,
          access.id,
        );

        return {
          courseId,
          courseName: access.enrollment.batch.course.title,
          batchName: access.enrollment.batch.name,
          batchCode: access.enrollment.batch.batchCode,
          ...courseProgress,
          lastAccessedAt: access.updatedAt,
        };
      }),
    );

    return {
      data: {
        studentId,
        courses: courseReports,
      },
    };
  }

  async getBatchProgressReport(
    batchId: string,
    courseId?: string,
  ) {
    const batch = await this.batchRepository.findOne({
      where: { id: batchId },
      relations: {
        course: true,
      },
    });

    if (!batch) {
      throw new NotFoundException('Batch not found.');
    }

    if (courseId && batch.course.id !== courseId) {
      throw new NotFoundException(
        'Batch does not belong to the specified course.',
      );
    }

    const now = new Date();

    const accesses = await this.accessRepository.find({
      where: {
        batchId,
        status: StudentLmsAccessStatus.ACTIVE,
      },
      relations: {
        student: true,
      },
    });

    const validAccesses = accesses.filter((access) => {
      if (
        access.accessUntil &&
        access.accessUntil <= now
      ) {
        return false;
      }

      return true;
    });

    const studentProgresses = await Promise.all(
      validAccesses.map(async (access) => {
        const courseProgress = await this.getCourseProgressAggregated(
          batch.course.id,
          access.id,
        );

        return {
          studentId: access.studentId,
          studentName: `${access.student.firstName ?? ''} ${access.student.lastName ?? ''}`.trim(),
          ...courseProgress,
          lastAccessedAt: access.updatedAt,
        };
      }),
    );

    const totalStudents = studentProgresses.length;
    const studentsCompleted = studentProgresses.filter(
      (s) => s.progressPercent >= 100,
    ).length;

    const averageProgressPercent =
      totalStudents > 0
        ? Number(
            (
              studentProgresses.reduce(
                (sum, s) => sum + s.progressPercent,
                0,
              ) / totalStudents
            ).toFixed(2),
          )
        : 0;

    return {
      data: {
        batchId,
        batchName: batch.name,
        batchCode: batch.batchCode,
        courseId: batch.course.id,
        courseName: batch.course.title,
        totalStudents,
        studentsCompleted,
        averageProgressPercent,
        students: studentProgresses,
      },
    };
  }

  async getCourseProgressReport(courseId: string) {
    const course = await this.courseRepository.findOne({
      where: { id: courseId },
    });

    if (!course) {
      throw new NotFoundException('Course not found.');
    }

    const now = new Date();

    const accesses = await this.accessRepository.find({
      where: {
        batch: {
          courseId,
        },
        status: StudentLmsAccessStatus.ACTIVE,
      },
      relations: {
        student: true,
        batch: true,
      },
    });

    const validAccesses = accesses.filter((access) => {
      if (
        access.accessUntil &&
        access.accessUntil <= now
      ) {
        return false;
      }

      return true;
    });

    const studentProgresses = await Promise.all(
      validAccesses.map(async (access) => {
        const courseProgress = await this.getCourseProgressAggregated(
          courseId,
          access.id,
        );

        return {
          studentId: access.studentId,
          studentName: `${access.student.firstName ?? ''} ${access.student.lastName ?? ''}`.trim(),
          batchName: access.batch.name,
          ...courseProgress,
          lastAccessedAt: access.updatedAt,
        };
      }),
    );

    const totalStudents = studentProgresses.length;
    const studentsCompleted = studentProgresses.filter(
      (s) => s.progressPercent >= 100,
    ).length;

    const averageProgressPercent =
      totalStudents > 0
        ? Number(
            (
              studentProgresses.reduce(
                (sum, s) => sum + s.progressPercent,
                0,
              ) / totalStudents
            ).toFixed(2),
          )
        : 0;

    return {
      data: {
        courseId,
        courseName: course.title,
        totalStudents,
        studentsCompleted,
        averageProgressPercent,
        students: studentProgresses,
      },
    };
  }

  private async getCourseProgressAggregated(
    courseId: string,
    accessId: string,
  ) {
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

    let completedProgressCount = 0;

    if (lessonIds.length > 0) {
      completedProgressCount = await this.progressRepository
        .createQueryBuilder('progress')
        .innerJoin('progress.lesson', 'lesson')
        .where(
          'progress.student_lms_access_id = :accessId',
          { accessId },
        )
        .andWhere('lesson.id IN (:...lessonIds)', { lessonIds })
        .andWhere('progress.status = :progressStatus', {
          progressStatus: LessonProgressStatus.COMPLETED,
        })
        .getCount();
    }

    return {
      totalRequiredLessons: totalLessons,
      completedLessons: completedProgressCount,
      remainingLessons: totalLessons - completedProgressCount,
      progressPercent: totalLessons
        ? Number(
            ((completedProgressCount / totalLessons) * 100).toFixed(2),
          )
        : 0,
    };
  }
}
