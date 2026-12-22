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
import { User } from '../../users/entities/user.entity.js';
import { BatchLearningReleaseMode } from '../enums/batch-learning-release-mode.enum.js';
import { BatchLearningStatus } from '../enums/batch-learning-status.enum.js';

/**
 * LMS configuration for a single batch. One batch has at most one learning
 * configuration, controlling how reusable course content is delivered.
 */
@Entity('batch_learning_settings')
@Index('UQ_batch_learning_settings_batch_id', ['batchId'], { unique: true })
@Index('IDX_batch_learning_settings_status', ['status'])
export class BatchLearningSetting {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'batch_id', type: 'uuid' })
  batchId: string;

  @ManyToOne(() => Batch, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'batch_id',
    foreignKeyConstraintName: 'FK_batch_learning_settings_batch_id',
  })
  batch: Batch;

  @Column({ name: 'access_start_at', type: 'timestamptz', nullable: true })
  accessStartAt: Date | null;

  @Column({ name: 'access_end_at', type: 'timestamptz', nullable: true })
  accessEndAt: Date | null;

  @Column({
    type: 'enum',
    enum: BatchLearningReleaseMode,
    enumName: 'batch_learning_release_mode_enum',
    default: BatchLearningReleaseMode.ALL_AT_ONCE,
  })
  releaseMode: BatchLearningReleaseMode;

  @Column({
    type: 'enum',
    enum: BatchLearningStatus,
    enumName: 'batch_learning_status_enum',
    default: BatchLearningStatus.DRAFT,
  })
  status: BatchLearningStatus;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'created_by',
    foreignKeyConstraintName: 'FK_batch_learning_settings_created_by',
  })
  creator: User | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
