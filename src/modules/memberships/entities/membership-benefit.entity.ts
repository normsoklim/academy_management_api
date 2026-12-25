import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

// See membership-plan.entity.ts for why the cycle uses a type-only alias.
import type { MembershipPlanBenefit as MembershipPlanBenefitType } from './membership-plan-benefit.entity.js';
import { MembershipPlanBenefit } from './membership-plan-benefit.entity.js';

/**
 * A reusable benefit that can be assigned to more than one membership plan,
 * such as event access, a course discount or priority registration.
 */
@Entity('membership_benefits')
@Index('UQ_membership_benefits_code', ['code'], { unique: true })
export class MembershipBenefit {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 50 })
  code: string;

  @Column({ type: 'varchar', length: 150 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  @OneToMany(
    () => MembershipPlanBenefit,
    (planBenefit) => planBenefit.benefit,
  )
  planBenefits: MembershipPlanBenefitType[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
