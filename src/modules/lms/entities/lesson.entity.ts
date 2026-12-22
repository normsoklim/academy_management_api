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

import { LearningModule } from './learning-module.entity.js';
import { User } from '../../users/entities/user.entity.js';
import type { LearningMaterial as LearningMaterialType } from './learning-material.entity.js';
import { LearningMaterial } from './learning-material.entity.js';
import { LessonType } from '../enums/lesson-type.enum.js';
import { LessonStatus } from '../enums/lesson-status.enum.js';

/**
 * Individual lesson inside a learning module.
 * Lessons are reusable content; students access them only through batch
 * delivery settings that grant availability per batch.
 */
@Entity('lessons')
@Index('UQ_lessons_module_id_display_order', ['moduleId', 'displayOrder'], {
  unique: true,
})
@Index('IDX_lessons_module_id', ['moduleId'])
@Index('IDX_lessons_status', ['status'])
export class Lesson {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'module_id', type: 'uuid' })
  moduleId: string;

  @ManyToOne(() => LearningModule, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'module_id',
    foreignKeyConstraintName: 'FK_lessons_module_id',
  })
  module: LearningModule;

  @Column({ type: 'varchar', length: 200 })
  title: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({
    type: 'enum',
    enum: LessonType,
    enumName: 'lesson_type_enum',
  })
  lessonType: LessonType;

  @Column({ type: 'text', nullable: true })
  content: string | null;

  @Column({ name: 'duration_minutes', type: 'integer', default: 0 })
  durationMinutes: number;

  @Column({ name: 'is_required', type: 'boolean', default: true })
  isRequired: boolean;

  @Column({ name: 'display_order', type: 'integer' })
  displayOrder: number;

  @Column({
    type: 'enum',
    enum: LessonStatus,
    enumName: 'lesson_status_enum',
    default: LessonStatus.DRAFT,
  })
  status: LessonStatus;

  @Column({ name: 'published_at', type: 'timestamptz', nullable: true })
  publishedAt: Date | null;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'created_by',
    foreignKeyConstraintName: 'FK_lessons_created_by',
  })
  creator: User | null;

  @Column({ name: 'updated_by', type: 'uuid', nullable: true })
  updatedBy: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'updated_by',
    foreignKeyConstraintName: 'FK_lessons_updated_by',
  })
  updater: User | null;

  @OneToMany(() => LearningMaterial, (material) => material.lesson)
  materials: LearningMaterialType[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}
