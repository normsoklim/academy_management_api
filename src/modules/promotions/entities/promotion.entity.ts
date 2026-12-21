import {
  Check,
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

import { User } from '../../users/entities/user.entity.js';
import { PromotionType } from '../enums/promotion-type.enum.js';
import { PromotionStatus } from '../enums/promotion-status.enum.js';
import { DiscountType } from '../enums/discount-type.enum.js';
import type { PromotionCourse as PromotionCourseType } from './promotion-course.entity.js';
import { PromotionCourse } from './promotion-course.entity.js';
import type { PromotionCategory as PromotionCategoryType } from './promotion-category.entity.js';
import { PromotionCategory } from './promotion-category.entity.js';
import type { PromotionBatch as PromotionBatchType } from './promotion-batch.entity.js';
import { PromotionBatch } from './promotion-batch.entity.js';
import type { PromotionGroupTier as PromotionGroupTierType } from './promotion-group-tier.entity.js';
import { PromotionGroupTier } from './promotion-group-tier.entity.js';
import type { PromotionUsage as PromotionUsageType } from './promotion-usage.entity.js';
import { PromotionUsage } from './promotion-usage.entity.js';
import type { EnrollmentDiscountSnapshot as EnrollmentDiscountSnapshotType } from './enrollment-discount-snapshot.entity.js';
import { EnrollmentDiscountSnapshot } from './enrollment-discount-snapshot.entity.js';

/**
 * An administrator-defined promotion that can reduce the price of a course
 * enrollment.
 *
 * `type` describes *when* or *how* the promotion is offered (percentage,
 * fixed amount, BOGO, group, early bird) while `discountType` describes *how*
 * the saving is calculated. For example an early-bird promotion that gives
 * 20% off is stored as `type = EARLY_BIRD`, `discountType = PERCENTAGE`,
 * `discountValue = 20.00`.
 *
 * Monetary columns use PostgreSQL `NUMERIC` and are represented as strings in
 * TypeScript so decimal precision is never lost through JavaScript numbers.
 *
 * Promotions are never hard-deleted once used: they are disabled so historical
 * enrollment and invoice records keep pointing at a valid row.
 */
@Entity('promotions')
@Check(
  'CHK_promotions_discount_value',
  `"discount_value" IS NULL OR "discount_value" >= 0`,
)
@Check('CHK_promotions_validity', `"end_at" > "start_at"`)
@Check(
  'CHK_promotions_usage_limits',
  `("usage_limit" IS NULL OR "usage_limit" >= 0) AND ("usage_limit_per_user" IS NULL OR "usage_limit_per_user" >= 0)`,
)
@Check(
  'CHK_promotions_bogo_quantities',
  `("buy_quantity" IS NULL OR "buy_quantity" >= 1) AND ("free_quantity" IS NULL OR "free_quantity" >= 1)`,
)
@Index('UQ_promotions_code', ['code'], { unique: true })
@Index('IDX_promotions_status', ['status'])
@Index('IDX_promotions_validity', ['startAt', 'endAt'])
export class Promotion {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 150 })
  name: string;

  @Column({ type: 'varchar', length: 50, nullable: true })
  code: string | null;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({
    type: 'enum',
    enum: PromotionType,
    enumName: 'promotion_type_enum',
  })
  type: PromotionType;

  @Column({
    name: 'discount_type',
    type: 'enum',
    enum: DiscountType,
    enumName: 'discount_type_enum',
  })
  discountType: DiscountType;

  @Column({
    name: 'discount_value',
    type: 'numeric',
    precision: 12,
    scale: 2,
    nullable: true,
  })
  discountValue: string | null;

  @Column({ type: 'varchar', length: 3, default: 'USD' })
  currency: string;

  @Column({ name: 'start_at', type: 'timestamptz' })
  startAt: Date;

  @Column({ name: 'end_at', type: 'timestamptz' })
  endAt: Date;

  @Column({ name: 'min_quantity', type: 'int', nullable: true })
  minQuantity: number | null;

  @Column({
    name: 'min_order_amount',
    type: 'numeric',
    precision: 12,
    scale: 2,
    nullable: true,
  })
  minOrderAmount: string | null;

  @Column({
    name: 'max_discount_amount',
    type: 'numeric',
    precision: 12,
    scale: 2,
    nullable: true,
  })
  maxDiscountAmount: string | null;

  @Column({ name: 'usage_limit', type: 'int', nullable: true })
  usageLimit: number | null;

  @Column({ name: 'usage_limit_per_user', type: 'int', nullable: true })
  usageLimitPerUser: number | null;

  /**
   * BOGO configuration: how many eligible seats must be purchased and how
   * many eligible seats are free. Kept nullable because only BOGO promotions
   * use these columns.
   */
  @Column({ name: 'buy_quantity', type: 'int', nullable: true })
  buyQuantity: number | null;

  @Column({ name: 'free_quantity', type: 'int', nullable: true })
  freeQuantity: number | null;

  @Column({ type: 'int', default: 0 })
  priority: number;

  @Column({
    type: 'enum',
    enum: PromotionStatus,
    enumName: 'promotion_status_enum',
    default: PromotionStatus.DRAFT,
  })
  status: PromotionStatus;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'created_by',
    foreignKeyConstraintName: 'FK_promotions_created_by',
  })
  creator: User | null;

  @Column({ name: 'updated_by', type: 'uuid', nullable: true })
  updatedBy: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'updated_by',
    foreignKeyConstraintName: 'FK_promotions_updated_by',
  })
  updater: User | null;

  @OneToMany(() => PromotionCourse, (item) => item.promotion)
  courses: PromotionCourseType[];

  @OneToMany(() => PromotionCategory, (item) => item.promotion)
  categories: PromotionCategoryType[];

  @OneToMany(() => PromotionBatch, (item) => item.promotion)
  batches: PromotionBatchType[];

  @OneToMany(() => PromotionGroupTier, (tier) => tier.promotion)
  groupTiers: PromotionGroupTierType[];

  @OneToMany(() => PromotionUsage, (usage) => usage.promotion)
  usages: PromotionUsageType[];

  @OneToMany(() => EnrollmentDiscountSnapshot, (snapshot) => snapshot.promotion)
  snapshots: EnrollmentDiscountSnapshotType[];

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
