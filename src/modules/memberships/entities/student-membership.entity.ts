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

import { Student } from '../../students/entities/student.entity.js';
import { User } from '../../users/entities/user.entity.js';
import { MembershipPlan } from './membership-plan.entity.js';
import type { MembershipStatusHistory as MembershipStatusHistoryType } from './membership-status-history.entity.js';
import { MembershipStatusHistory } from './membership-status-history.entity.js';
import { MembershipStatus } from '../enums/membership-status.enum.js';
import { MembershipDuration } from '../enums/membership-duration.enum.js';

/**
 * A student's actual membership entitlement for one purchased period.
 *
 * Plan name, duration, price and currency are purchase-time snapshots. If the
 * academy later changes the Gold plan price, memberships already sold keep the
 * price the student agreed to.
 *
 * A membership is created as PENDING_PAYMENT and only becomes ACTIVE after its
 * invoice payment is verified. Lifetime memberships have a null `endDate`.
 */
@Entity('student_memberships')
@Index('UQ_student_memberships_membership_number', ['membershipNumber'], {
  unique: true,
})
@Index('IDX_student_memberships_student_status', ['studentId', 'status'])
@Index('IDX_student_memberships_end_date', ['endDate'])
export class StudentMembership {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    name: 'membership_number',
    type: 'varchar',
    length: 50,
  })
  membershipNumber: string;

  @Column({ name: 'student_id', type: 'uuid' })
  studentId: string;

  @ManyToOne(() => Student, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'student_id',
    foreignKeyConstraintName: 'FK_student_memberships_student',
  })
  student: Student;

  @Column({ name: 'plan_id', type: 'uuid' })
  planId: string;

  @ManyToOne(() => MembershipPlan, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'plan_id',
    foreignKeyConstraintName: 'FK_student_memberships_plan',
  })
  plan: MembershipPlan;

  @Column({
    type: 'enum',
    enum: MembershipStatus,
    enumName: 'student_memberships_status_enum',
    default: MembershipStatus.PENDING_PAYMENT,
  })
  status: MembershipStatus;

  // Purchase-time snapshots.
  @Column({ name: 'plan_name', type: 'varchar', length: 150 })
  planName: string;

  @Column({
    name: 'duration_type',
    type: 'enum',
    enum: MembershipDuration,
    enumName: 'membership_duration_enum',
  })
  durationType: MembershipDuration;

  @Column({ name: 'duration_days', type: 'int', nullable: true })
  durationDays: number | null;

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  price: string;

  @Column({ type: 'varchar', length: 3 })
  currency: string;

  @Column({ name: 'start_date', type: 'date', nullable: true })
  startDate: string | null;

  @Column({ name: 'end_date', type: 'date', nullable: true })
  endDate: string | null;

  @Column({ name: 'auto_renew', type: 'boolean', default: false })
  autoRenew: boolean;

  @Column({ name: 'activated_at', type: 'timestamptz', nullable: true })
  activatedAt: Date | null;

  @Column({ name: 'cancelled_at', type: 'timestamptz', nullable: true })
  cancelledAt: Date | null;

  @Column({ name: 'cancel_reason', type: 'text', nullable: true })
  cancelReason: string | null;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'created_by',
    foreignKeyConstraintName: 'FK_student_memberships_created_by',
  })
  creator: User | null;

  @OneToMany(
    () => MembershipStatusHistory,
    (history) => history.membership,
  )
  statusHistory: MembershipStatusHistoryType[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({
    name: 'deleted_at',
    type: 'timestamptz',
    nullable: true,
  })
  deletedAt: Date | null;
}
