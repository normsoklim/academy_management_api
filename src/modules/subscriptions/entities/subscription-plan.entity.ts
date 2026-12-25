import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { BillingInterval } from '../enums/billing-interval.enum.js';
import { SubscriptionPlanFeature } from './subscription-plan-feature.entity.js';

@Entity('subscription_plans')
@Index('UQ_subscription_plans_code', ['code'], { unique: true })
@Index('IDX_subscription_plans_active_public', ['isActive', 'isPublic'])
export class SubscriptionPlan {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 50 })
  code: string;

  @Column({ type: 'varchar', length: 150 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({
    name: 'billing_interval',
    type: 'enum',
    enum: BillingInterval,
    enumName: 'billing_interval_enum',
  })
  billingInterval: BillingInterval;

  @Column({
    name: 'interval_count',
    type: 'int',
    default: 1,
  })
  intervalCount: number;

  @Column({
    type: 'numeric',
    precision: 12,
    scale: 2,
  })
  price: string;

  @Column({ type: 'varchar', length: 3, default: 'USD' })
  currency: string;

  @Column({ name: 'trial_days', type: 'int', default: 0 })
  trialDays: number;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  @Column({ name: 'is_public', type: 'boolean', default: true })
  isPublic: boolean;

  @Column({ name: 'sort_order', type: 'int', default: 0 })
  sortOrder: number;

  @OneToMany(
    () => SubscriptionPlanFeature,
    (feature) => feature.plan,
  )
  features: SubscriptionPlanFeature[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}
