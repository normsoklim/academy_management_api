import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { Enrollment } from '../../enrollments/entities/enrollment.entity.js';
// See enrollment-status-history.entity.ts: the dual import keeps the
// Promotion <-> EnrollmentDiscountSnapshot cycle evaluable under ESM.
import type { Promotion as PromotionType } from './promotion.entity.js';
import { Promotion } from './promotion.entity.js';
import { DiscountSource } from '../enums/discount-source.enum.js';
import { DiscountType } from '../enums/discount-type.enum.js';

/**
 * The exact discount applied to one enrollment, preserved as a historical
 * snapshot.
 *
 * Promotion settings can change later, but an existing enrollment must keep
 * showing the discount that was agreed at the time. For membership discounts
 * `promotionId` is null and `discountSource` is MEMBERSHIP.
 *
 * One snapshot per enrollment matches the no-stacking rule: only the single
 * highest eligible discount is applied.
 */
@Entity('enrollment_discount_snapshots')
@Check(
  'CHK_enrollment_discount_snapshots_amounts',
  `"original_amount" >= 0 AND "discount_amount" >= 0 AND "final_amount" >= 0 AND "discount_amount" <= "original_amount"`,
)
@Index('UQ_enrollment_discount_snapshots_enrollment', ['enrollmentId'], {
  unique: true,
})
@Index('IDX_enrollment_discount_snapshots_promotion_id', ['promotionId'])
export class EnrollmentDiscountSnapshot {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'enrollment_id', type: 'uuid' })
  enrollmentId: string;

  @ManyToOne(() => Enrollment, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'enrollment_id',
    foreignKeyConstraintName: 'FK_enrollment_discount_snapshots_enrollment',
  })
  enrollment: Enrollment;

  @Column({ name: 'promotion_id', type: 'uuid', nullable: true })
  promotionId: string | null;

  @ManyToOne(() => Promotion, (promotion) => promotion.snapshots, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({
    name: 'promotion_id',
    foreignKeyConstraintName: 'FK_enrollment_discount_snapshots_promotion',
  })
  promotion: PromotionType | null;

  @Column({
    name: 'discount_source',
    type: 'enum',
    enum: DiscountSource,
    enumName: 'discount_source_enum',
  })
  discountSource: DiscountSource;

  @Column({ name: 'promotion_name', type: 'varchar', length: 150 })
  promotionName: string;

  @Column({
    name: 'promotion_code',
    type: 'varchar',
    length: 50,
    nullable: true,
  })
  promotionCode: string | null;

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
  })
  discountValue: string;

  @Column({
    name: 'original_amount',
    type: 'numeric',
    precision: 12,
    scale: 2,
  })
  originalAmount: string;

  @Column({
    name: 'discount_amount',
    type: 'numeric',
    precision: 12,
    scale: 2,
  })
  discountAmount: string;

  @Column({
    name: 'final_amount',
    type: 'numeric',
    precision: 12,
    scale: 2,
  })
  finalAmount: string;

  @Column({ type: 'varchar', length: 3 })
  currency: string;

  @Column({ name: 'calculation_details', type: 'jsonb', nullable: true })
  calculationDetails: Record<string, unknown> | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
