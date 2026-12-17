import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { User } from '../../users/entities/user.entity.js';
// See enrollment-status-history.entity.ts: the dual import keeps the
// StudentMembership <-> MembershipStatusHistory cycle evaluable under ESM.
import type { StudentMembership as StudentMembershipType } from './student-membership.entity.js';
import { StudentMembership } from './student-membership.entity.js';
import { MembershipStatus } from '../enums/membership-status.enum.js';

/**
 * Append-only audit trail of membership status transitions.
 *
 * The initial row (oldStatus null) is written when the membership is created,
 * and every later transition writes another row. The current status lives on
 * `student_memberships`; this table explains how it got there.
 */
@Entity('membership_status_history')
@Index('IDX_membership_status_history_membership_id', ['membershipId'])
export class MembershipStatusHistory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'membership_id', type: 'uuid' })
  membershipId: string;

  @ManyToOne(
    () => StudentMembership,
    (membership) => membership.statusHistory,
    { nullable: false, onDelete: 'CASCADE' },
  )
  @JoinColumn({
    name: 'membership_id',
    foreignKeyConstraintName: 'FK_membership_status_history_membership',
  })
  membership: StudentMembershipType;

  @Column({
    name: 'old_status',
    type: 'enum',
    enum: MembershipStatus,
    enumName: 'student_memberships_status_enum',
    nullable: true,
  })
  oldStatus: MembershipStatus | null;

  @Column({
    name: 'new_status',
    type: 'enum',
    enum: MembershipStatus,
    enumName: 'student_memberships_status_enum',
  })
  newStatus: MembershipStatus;

  @Column({ name: 'changed_by', type: 'uuid', nullable: true })
  changedBy: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'changed_by',
    foreignKeyConstraintName: 'FK_membership_status_history_changed_by',
  })
  changer: User | null;

  @Column({ type: 'text', nullable: true })
  reason: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
