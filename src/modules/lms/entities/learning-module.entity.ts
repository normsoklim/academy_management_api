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
import { User } from '../../users/entities/user.entity.js';
import type { Lesson } from './lesson.entity.js';
import { LearningModuleStatus } from '../enums/learning-module-status.enum.js';

/**
 * Reusable learning module belonging to an existing course.
 * Modules are course-level content; multiple batches can reuse the same
 * modules through batch delivery settings.
 */
@Entity('learning_modules')
@Index('UQ_learning_modules_course_id_display_order', ['courseId', 'displayOrder'], {
  unique: true,
})
@Index('IDX_learning_modules_course_id', ['courseId'])
@Index('IDX_learning_modules_status', ['status'])
export class LearningModule {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'course_id', type: 'uuid' })
  courseId: string;

  @ManyToOne(() => Course, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'course_id',
    foreignKeyConstraintName: 'FK_learning_modules_course_id',
  })
  course: Course;

  @Column({ type: 'varchar', length: 200 })
  title: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ name: 'display_order', type: 'integer' })
  displayOrder: number;

  @Column({
    type: 'enum',
    enum: LearningModuleStatus,
    enumName: 'learning_module_status_enum',
    default: LearningModuleStatus.DRAFT,
  })
  status: LearningModuleStatus;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'created_by',
    foreignKeyConstraintName: 'FK_learning_modules_created_by',
  })
  creator: User | null;

  @Column({ name: 'updated_by', type: 'uuid', nullable: true })
  updatedBy: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'updated_by',
    foreignKeyConstraintName: 'FK_learning_modules_updated_by',
  })
  updater: User | null;

  @OneToMany('Lesson', (lesson: Lesson) => lesson.module)
  lessons: Lesson[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}
