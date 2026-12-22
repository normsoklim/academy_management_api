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

import { Assignment } from './assignment.entity.js';
import type { Assignment as AssignmentType } from './assignment.entity.js';
import { Batch } from '../../batches/entities/batch.entity.js';

/**
 * Batch-specific assignment availability and deadlines.
 */
@Entity('batch_assignment_settings')
@Index('UQ_batch_assignment_settings_assignment_id_batch_id', ['assignmentId', 'batchId'], {
  unique: true,
})
@Index('IDX_batch_assignment_settings_batch_id', ['batchId'])
export class BatchAssignmentSetting {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'assignment_id', type: 'uuid' })
  assignmentId: string;

  @ManyToOne(() => Assignment, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'assignment_id',
    foreignKeyConstraintName: 'FK_batch_assignment_settings_assignment_id',
  })
  assignment: AssignmentType;

  @Column({ name: 'batch_id', type: 'uuid' })
  batchId: string;

  @ManyToOne(() => Batch, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'batch_id',
    foreignKeyConstraintName: 'FK_batch_assignment_settings_batch_id',
  })
  batch: Batch;

  @Column({ name: 'available_from', type: 'timestamptz', nullable: true })
  availableFrom: Date | null;

  @Column({ name: 'due_at', type: 'timestamptz', nullable: true })
  dueAt: Date | null;

  @Column({ name: 'late_submission_allowed', type: 'boolean', default: false })
  lateSubmissionAllowed: boolean;

  @Column({
    name: 'late_penalty_percent',
    type: 'numeric',
    precision: 5,
    scale: 2,
    default: '0.00',
  })
  latePenaltyPercent: string;

  @Column({ name: 'is_available', type: 'boolean', default: true })
  isAvailable: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
