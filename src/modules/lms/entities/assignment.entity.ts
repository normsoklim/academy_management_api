import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { Course } from '../../courses/entities/course.entity.js';
import { LearningModule } from './learning-module.entity.js';
import { Lesson } from './lesson.entity.js';
import { User } from '../../users/entities/user.entity.js';
import { AssignmentStatus } from '../enums/assignment-status.enum.js';
import { BatchAssignmentSetting } from './batch-assignment-setting.entity.js';
import { AssignmentSubmission } from './assignment-submission.entity.js';

/**
 * Reusable assignment belonging to a course. Each batch configures its own
 * availability and deadline through batch_assignment_settings.
 */
@Entity('assignments')
@Index('IDX_assignments_course_id', ['courseId'])
@Index('IDX_assignments_module_id', ['moduleId'])
@Index('IDX_assignments_lesson_id', ['lessonId'])
@Index('IDX_assignments_status', ['status'])
export class Assignment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'course_id', type: 'uuid' })
  courseId: string;

  @ManyToOne(() => Course, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'course_id',
    foreignKeyConstraintName: 'FK_assignments_course_id',
  })
  course: Course;

  @Column({ name: 'module_id', type: 'uuid', nullable: true })
  moduleId: string | null;

  @ManyToOne(() => LearningModule, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'module_id',
    foreignKeyConstraintName: 'FK_assignments_module_id',
  })
  module: LearningModule | null;

  @Column({ name: 'lesson_id', type: 'uuid', nullable: true })
  lessonId: string | null;

  @ManyToOne(() => Lesson, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'lesson_id',
    foreignKeyConstraintName: 'FK_assignments_lesson_id',
  })
  lesson: Lesson | null;

  @Column({ type: 'varchar', length: 200 })
  title: string;

  @Column({ type: 'text' })
  description: string;

  @Column({ type: 'text', nullable: true })
  instructions: string | null;

  @Column({ name: 'max_score', type: 'numeric', precision: 8, scale: 2 })
  maxScore: string;

  @Column({ name: 'due_at', type: 'timestamptz', nullable: true })
  dueAt: Date | null;

  @Column({ name: 'allow_late_submission', type: 'boolean', default: false })
  allowLateSubmission: boolean;

  @Column({ name: 'allow_resubmission', type: 'boolean', default: false })
  allowResubmission: boolean;

  @Column({ name: 'max_attempts', type: 'integer', default: 1 })
  maxAttempts: number;

  @Column({
    type: 'enum',
    enum: AssignmentStatus,
    enumName: 'assignment_status_enum',
    default: AssignmentStatus.DRAFT,
  })
  status: AssignmentStatus;

  @Column({ name: 'published_at', type: 'timestamptz', nullable: true })
  publishedAt: Date | null;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'created_by',
    foreignKeyConstraintName: 'FK_assignments_created_by',
  })
  creator: User | null;

  @OneToMany(() => BatchAssignmentSetting, (setting) => setting.assignment)
  batchSettings: BatchAssignmentSetting[];

  @OneToMany(() => AssignmentSubmission, (submission) => submission.assignment)
  submissions: AssignmentSubmission[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}
