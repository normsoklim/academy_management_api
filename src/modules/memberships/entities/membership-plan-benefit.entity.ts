import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

// See enrollment-status-history.entity.ts: the dual import keeps the
// MembershipPlanBenefit <-> MembershipPlan / MembershipBenefit cycles
// evaluable under ESM.
import type { MembershipPlan as MembershipPlanType } from './membership-plan.entity.js';
import { MembershipPlan } from './membership-plan.entity.js';
import type { MembershipBenefit as MembershipBenefitType } from './membership-benefit.entity.js';
import { MembershipBenefit } from './membership-benefit.entity.js';

/**
 * Junction table connecting a membership plan to the benefits it includes.
 *
 * The unique index prevents the same benefit from being added to a plan twice.
 */
@Entity('membership_plan_benefits')
@Index('UQ_membership_plan_benefits_plan_benefit', ['planId', 'benefitId'], {
  unique: true,
})
export class MembershipPlanBenefit {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'plan_id', type: 'uuid' })
  planId: string;

  @ManyToOne(() => MembershipPlan, (plan) => plan.planBenefits, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({
    name: 'plan_id',
    foreignKeyConstraintName: 'FK_membership_plan_benefits_plan',
  })
  plan: MembershipPlanType;

  @Column({ name: 'benefit_id', type: 'uuid' })
  benefitId: string;

  @ManyToOne(() => MembershipBenefit, (benefit) => benefit.planBenefits, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({
    name: 'benefit_id',
    foreignKeyConstraintName: 'FK_membership_plan_benefits_benefit',
  })
  benefit: MembershipBenefitType;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
