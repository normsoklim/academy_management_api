import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

// See batch-trainer.entity.ts: the dual import keeps the Batch <->
// BatchStatusHistory cycle evaluable under ESM.
import type { Batch as BatchType } from './batch.entity.js';
import { Batch } from './batch.entity.js';
import { User } from '../../users/entities/user.entity.js';
import { BatchStatus } from '../enums/batch-status.enum.js';

/**
 * Append-only audit trail of every batch status transition. Rows are never
 * updated or deleted; the current status lives on `batches.status`.
 */
@Entity('batch_status_history')
@Index('IDX_batch_status_history_batch_id', ['batchId'])
export class BatchStatusHistory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'batch_id', type: 'uuid' })
  batchId: string;

  @ManyToOne(() => Batch, (batch) => batch.statusHistory, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'batch_id' })
  batch: BatchType;

  @Column({
    name: 'old_status',
    type: 'enum',
    enum: BatchStatus,
    enumName: 'batches_status_enum',
    nullable: true,
  })
  oldStatus: BatchStatus | null;

  @Column({
    name: 'new_status',
    type: 'enum',
    enum: BatchStatus,
    enumName: 'batches_status_enum',
  })
  newStatus: BatchStatus;

  @Column({ name: 'changed_by', type: 'uuid', nullable: true })
  changedBy: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'changed_by' })
  changer: User | null;

  @Column({ type: 'text', nullable: true })
  reason: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}