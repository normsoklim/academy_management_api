import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { StudentLmsAccess } from './student-lms-access.entity.js';
import type { StudentLmsAccess as StudentLmsAccessType } from './student-lms-access.entity.js';
import { Lesson } from './lesson.entity.js';
import { LessonProgressStatus } from '../enums/lesson-progress-status.enum.js';

/**
 * Tracks individual student lesson progress. Module and course progress are
 * calculated from lesson progress records; no separate totals are stored.
 */
@Entity('lesson_progress')
@Index('UQ_lesson_progress_access_id_lesson_id', ['studentLmsAccessId', 'lessonId'], {
  unique: true,
})
@Index('IDX_lesson_progress_access_id', ['studentLmsAccessId'])
@Index('IDX_lesson_progress_lesson_id', ['lessonId'])
@Index('IDX_lesson_progress_status', ['status'])
@Check(
  'CHK_lesson_progress_percent',
  '"progress_percent" >= 0 AND "progress_percent" <= 100',
)
@Check(
  'CHK_lesson_progress_video_seconds',
  '"video_watched_seconds" >= 0 AND "last_video_position_seconds" >= 0',
)
export class LessonProgress {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'student_lms_access_id', type: 'uuid' })
  studentLmsAccessId: string;

  @ManyToOne(() => StudentLmsAccess, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'student_lms_access_id',
    foreignKeyConstraintName: 'FK_lesson_progress_access_id',
  })
  access: StudentLmsAccessType;

  @Column({ name: 'lesson_id', type: 'uuid' })
  lessonId: string;

  @ManyToOne(() => Lesson, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'lesson_id',
    foreignKeyConstraintName: 'FK_lesson_progress_lesson_id',
  })
  lesson: Lesson;

  @Column({
    type: 'enum',
    enum: LessonProgressStatus,
    enumName: 'lesson_progress_status_enum',
    default: LessonProgressStatus.NOT_STARTED,
  })
  status: LessonProgressStatus;

  @Column({
    name: 'progress_percent',
    type: 'numeric',
    precision: 5,
    scale: 2,
    default: '0.00',
  })
  progressPercent: string;

  @Column({ name: 'started_at', type: 'timestamptz', nullable: true })
  startedAt: Date | null;

  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
  completedAt: Date | null;

  @Column({ name: 'last_accessed_at', type: 'timestamptz', nullable: true })
  lastAccessedAt: Date | null;

  @Column({ name: 'video_watched_seconds', type: 'integer', default: 0 })
  videoWatchedSeconds: number;

  @Column({ name: 'video_duration_seconds', type: 'integer', nullable: true })
  videoDurationSeconds: number | null;

  @Column({ name: 'last_video_position_seconds', type: 'integer', default: 0 })
  lastVideoPositionSeconds: number;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
