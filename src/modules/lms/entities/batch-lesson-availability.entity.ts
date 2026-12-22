import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { Batch } from '../../batches/entities/batch.entity.js';
import { Lesson } from './lesson.entity.js';

/**
 * Controls when individual lessons become available to a batch.
 * Used when release_mode is SCHEDULED.
 */
@Entity('batch_lesson_availability')
@Index('UQ_batch_lesson_availability_batch_id_lesson_id', ['batchId', 'lessonId'], {
  unique: true,
})
@Index('IDX_batch_lesson_availability_batch_id', ['batchId'])
@Index('IDX_batch_lesson_availability_lesson_id', ['lessonId'])
export class BatchLessonAvailability {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'batch_id', type: 'uuid' })
  batchId: string;

  @ManyToOne(() => Batch, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'batch_id',
    foreignKeyConstraintName: 'FK_batch_lesson_availability_batch_id',
  })
  batch: Batch;

  @Column({ name: 'lesson_id', type: 'uuid' })
  lessonId: string;

  @ManyToOne(() => Lesson, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'lesson_id',
    foreignKeyConstraintName: 'FK_batch_lesson_availability_lesson_id',
  })
  lesson: Lesson;

  @Column({ name: 'release_at', type: 'timestamptz', nullable: true })
  releaseAt: Date | null;

  @Column({ name: 'is_available', type: 'boolean', default: true })
  isAvailable: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
