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

import { Quiz } from './quiz.entity.js';
import type { Quiz as QuizType } from './quiz.entity.js';
import { Batch } from '../../batches/entities/batch.entity.js';

/**
 * Controls quiz availability per batch.
 */
@Entity('batch_quiz_settings')
@Index('UQ_batch_quiz_settings_quiz_id_batch_id', ['quizId', 'batchId'], {
  unique: true,
})
@Index('IDX_batch_quiz_settings_batch_id', ['batchId'])
export class BatchQuizSetting {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'quiz_id', type: 'uuid' })
  quizId: string;

  @ManyToOne(() => Quiz, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'quiz_id',
    foreignKeyConstraintName: 'FK_batch_quiz_settings_quiz_id',
  })
  quiz: QuizType;

  @Column({ name: 'batch_id', type: 'uuid' })
  batchId: string;

  @ManyToOne(() => Batch, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'batch_id',
    foreignKeyConstraintName: 'FK_batch_quiz_settings_batch_id',
  })
  batch: Batch;

  @Column({ name: 'available_from', type: 'timestamptz', nullable: true })
  availableFrom: Date | null;

  @Column({ name: 'available_until', type: 'timestamptz', nullable: true })
  availableUntil: Date | null;

  @Column({ name: 'is_available', type: 'boolean', default: true })
  isAvailable: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
