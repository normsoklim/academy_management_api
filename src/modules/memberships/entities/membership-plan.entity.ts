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

import { MembershipDuration } from '../enums/membership-duration.enum.js';
// See enrollment-status-history.entity.ts: the dual import keeps the
// MembershipPlan <-> MembershipPlanBenefit cycle evaluable under ESM. The
// runtime class is only referenced inside the lazy relation arrow; the
// property annotation uses a type-only alias so no runtime metadata is
// emitted for it.
import type { MembershipPlanBenefit as MembershipPlanBenefitType } from './membership-plan-benefit.entity.js';
import { MembershipPlanBenefit } from './membership-plan-benefit.entity.js';

/**
 * A reusable membership product: what the academy sells, for how long and at
 * what price.
 *
 * The price and duration are copied into a student's membership when it is
 * purchased, so editing or archiving a plan never rewrites an existing
 * membership.
 */
@Entity('membership_plans')
@Index('UQ_membership_plans_code', ['code'], { unique: true })
@Index('UQ_membership_plans_name', ['name'], { unique: true })
@Index('IDX_membership_plans_active_public', ['isActive', 'isPublic'])
export class MembershipPlan {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 50 })
  code: string;

  @Column({ type: 'varchar', length: 150 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({
    name: 'duration_type',
    type: 'enum',
    enum: MembershipDuration,
    enumName: 'membership_duration_enum',
  })
  durationType: MembershipDuration;

  // Required for CUSTOM duration. Null for every other duration type.
  @Column({ name: 'duration_days', type: 'int', nullable: true })
  durationDays: number | null;

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  price: string;

  @Column({ type: 'varchar', length: 3, default: 'USD' })
  currency: string;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  @Column({ name: 'is_public', type: 'boolean', default: true })
  isPublic: boolean;

  @Column({ name: 'sort_order', type: 'int', default: 0 })
  sortOrder: number;

  @OneToMany(
    () => MembershipPlanBenefit,
    (planBenefit) => planBenefit.plan,
  )
  planBenefits: MembershipPlanBenefitType[];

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
