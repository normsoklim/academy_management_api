import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

// `Batch` is imported both as a type (for the relation property metadata) and
// as a value (for the lazy relation decorator). The dual import keeps the
// Batch <-> BatchTrainer cycle evaluable under ESM: property metadata does not
// touch the still-initializing `Batch` binding, while the decorator resolves it
// later, after both modules have finished evaluating.
import type { Batch as BatchType } from './batch.entity.js';
import { Batch } from './batch.entity.js';
import { Trainer } from '../../trainers/entities/trainer.entity.js';
import { User } from '../../users/entities/user.entity.js';

/**
 * Assignment of a trainer to a batch. A trainer is assigned to a batch, not to
 * a course, so the same trainer can teach different batches and several
 * trainers can teach one batch.
 */
@Entity('batch_trainers')
@Index('UQ_batch_trainers_batch_trainer', ['batchId', 'trainerId'], {
  unique: true,
})
@Index('IDX_batch_trainers_trainer_id', ['trainerId'])
export class BatchTrainer {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'batch_id', type: 'uuid' })
  batchId: string;

  @ManyToOne(() => Batch, (batch) => batch.trainers, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'batch_id' })
  batch: BatchType;

  @Column({ name: 'trainer_id', type: 'uuid' })
  trainerId: string;

  @ManyToOne(() => Trainer, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'trainer_id' })
  trainer: Trainer;

  @Column({ name: 'is_primary', type: 'boolean', default: false })
  isPrimary: boolean;

  @Column({ name: 'assigned_by', type: 'uuid', nullable: true })
  assignedBy: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'assigned_by' })
  assigner: User | null;

  @CreateDateColumn({ name: 'assigned_at', type: 'timestamptz' })
  assignedAt: Date;
}