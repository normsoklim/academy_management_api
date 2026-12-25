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
import { SubscriptionPlan } from './subscription-plan.entity.js';
import type { SubscriptionStatusHistory as SubscriptionStatusHistoryType } from './subscription-status-history.entity.js';
import { SubscriptionStatusHistory } from './subscription-status-history.entity.js';
import type { SubscriptionBillingCycle as SubscriptionBillingCycleType } from './subscription-billing-cycle.entity.js';
import { SubscriptionBillingCycle } from './subscription-billing-cycle.entity.js';
import { SubscriptionStatus } from '../enums/subscription-status.enum.js';
import { BillingInterval } from '../enums/billing-interval.enum.js';

@Entity('subscriptions')
@Index('UQ_subscriptions_subscription_number', ['subscriptionNumber'], {
  unique: true,
})
@Index('IDX_subscriptions_student_status', ['studentId', 'status'])
@Index('IDX_subscriptions_next_billing', ['nextBillingAt'], {
  where: `"status" = 'active'`,
})
@Index('IDX_subscriptions_student_plan', ['studentId', 'planId'])
export class Subscription {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'subscription_number', type: 'varchar', length: 50 })
  subscriptionNumber: string;

  @Column({ name: 'student_id', type: 'uuid' })
  studentId: string;

  @ManyToOne(() => Student, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'student_id',
    foreignKeyConstraintName: 'FK_subscriptions_student',
  })
  student: Student;

  @Column({ name: 'plan_id', type: 'uuid' })
  planId: string;

  @ManyToOne(() => SubscriptionPlan, { onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'plan_id',
    foreignKeyConstraintName: 'FK_subscriptions_plan',
  })
  plan: SubscriptionPlan;

  @Column({
    type: 'enum',
    enum: SubscriptionStatus,
    enumName: 'subscription_status_enum',
    default: SubscriptionStatus.PENDING_PAYMENT,
  })
  status: SubscriptionStatus;

  // Purchase-time snapshots. Plan updates must never change these values.
  @Column({ name: 'plan_name', type: 'varchar', length: 150 })
  planName: string;

  @Column({
    name: 'billing_interval',
    type: 'enum',
    enum: BillingInterval,
    enumName: 'billing_interval_enum',
  })
  billingInterval: BillingInterval;

  @Column({ name: 'interval_count', type: 'int', default: 1 })
  intervalCount: number;

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  price: string;

  @Column({ type: 'varchar', length: 3 })
  currency: string;

  @Column({ name: 'trial_ends_at', type: 'timestamptz', nullable: true })
  trialEndsAt: Date | null;

  @Column({ name: 'current_period_start', type: 'timestamptz', nullable: true })
  currentPeriodStart: Date | null;

  @Column({ name: 'current_period_end', type: 'timestamptz', nullable: true })
  currentPeriodEnd: Date | null;

  @Column({ name: 'next_billing_at', type: 'timestamptz', nullable: true })
  nextBillingAt: Date | null;

  @Column({ name: 'cancel_at_period_end', type: 'boolean', default: false })
  cancelAtPeriodEnd: boolean;

  @Column({ name: 'cancelled_at', type: 'timestamptz', nullable: true })
  cancelledAt: Date | null;

  @Column({ name: 'cancellation_reason', type: 'text', nullable: true })
  cancellationReason: string | null;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'created_by',
    foreignKeyConstraintName: 'FK_subscriptions_created_by',
  })
  creator: User | null;

  @OneToMany(() => SubscriptionBillingCycle, (cycle) => cycle.subscription)
  billingCycles: SubscriptionBillingCycleType[];

  @OneToMany(
    () => SubscriptionStatusHistory,
    (history) => history.subscription,
  )
  statusHistory: SubscriptionStatusHistoryType[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}
