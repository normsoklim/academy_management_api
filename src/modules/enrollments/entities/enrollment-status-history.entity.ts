import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

// See batch-trainer.entity.ts / batch-status-history.entity.ts: the dual import
// keeps the Enrollment <-> EnrollmentStatusHistory cycle evaluable under ESM.
import type { Enrollment as EnrollmentType } from './enrollment.entity.js';
import { Enrollment } from './enrollment.entity.js';
import { User } from '../../users/entities/user.entity.js';
import { EnrollmentStatus } from '../enums/enrollment-status.enum.js';

/**
 * Append-only audit trail of every enrollment status transition.
 *
 * The initial row (oldStatus null) is written when the enrollment is created,
 * and every later change writes another row. The current status lives on the
 * enrollment; this table explains how it got there.
 */
@Entity('enrollment_status_history')
@Index('IDX_enrollment_status_history_enrollment_id', ['enrollmentId'])
export class EnrollmentStatusHistory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'enrollment_id', type: 'uuid' })
  enrollmentId: string;

  @ManyToOne(
    () => Enrollment,
    (enrollment) => enrollment.statusHistory,
    { nullable: false, onDelete: 'RESTRICT' },
  )
  @JoinColumn({ name: 'enrollment_id' })
  enrollment: EnrollmentType;

  @Column({
    name: 'old_status',
    type: 'enum',
    enum: EnrollmentStatus,
    enumName: 'enrollments_status_enum',
    nullable: true,
  })
  oldStatus: EnrollmentStatus | null;

  @Column({
    name: 'new_status',
    type: 'enum',
    enum: EnrollmentStatus,
    enumName: 'enrollments_status_enum',
  })
  newStatus: EnrollmentStatus;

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