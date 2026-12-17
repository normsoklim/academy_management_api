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
// See membership-status-history.entity.ts: the dual import keeps the
// Subscription <-> SubscriptionStatusHistory cycle evaluable under ESM.
import type { Subscription as SubscriptionType } from './subscription.entity.js';
import { Subscription } from './subscription.entity.js';
import { SubscriptionStatus } from '../enums/subscription-status.enum.js';

@Entity('subscription_status_history')
@Index('IDX_subscription_status_history_subscription_id', ['subscriptionId'])
export class SubscriptionStatusHistory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'subscription_id', type: 'uuid' })
  subscriptionId: string;

  @ManyToOne(
    () => Subscription,
    (subscription) => subscription.statusHistory,
    { onDelete: 'RESTRICT' },
  )
  @JoinColumn({
    name: 'subscription_id',
    foreignKeyConstraintName: 'FK_subscription_status_history_subscription',
  })
  subscription: SubscriptionType;

  @Column({
    name: 'old_status',
    type: 'enum',
    enum: SubscriptionStatus,
    enumName: 'subscription_status_enum',
    nullable: true,
  })
  oldStatus: SubscriptionStatus | null;

  @Column({
    name: 'new_status',
    type: 'enum',
    enum: SubscriptionStatus,
    enumName: 'subscription_status_enum',
  })
  newStatus: SubscriptionStatus;

  @Column({ name: 'changed_by', type: 'uuid', nullable: true })
  changedBy: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'changed_by',
    foreignKeyConstraintName: 'FK_subscription_status_history_changed_by',
  })
  changer: User | null;

  @Column({ type: 'text', nullable: true })
  reason: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
