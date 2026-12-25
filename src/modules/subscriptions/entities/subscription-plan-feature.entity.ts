import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

// See membership-plan.entity.ts: the dual import keeps the
// SubscriptionPlan <-> SubscriptionPlanFeature cycle evaluable under ESM.
import type { SubscriptionPlan as SubscriptionPlanType } from './subscription-plan.entity.js';
import { SubscriptionPlan } from './subscription-plan.entity.js';

@Entity('subscription_plan_features')
@Index('UQ_subscription_plan_features_plan_code', ['planId', 'code'], {
  unique: true,
})
export class SubscriptionPlanFeature {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'plan_id', type: 'uuid' })
  planId: string;

  @ManyToOne(() => SubscriptionPlan, (plan) => plan.features, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({
    name: 'plan_id',
    foreignKeyConstraintName: 'FK_subscription_plan_features_plan',
  })
  plan: SubscriptionPlanType;

  @Column({ type: 'varchar', length: 50 })
  code: string;

  @Column({ type: 'varchar', length: 255 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ name: 'is_enabled', type: 'boolean', default: true })
  isEnabled: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
