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

import { User } from '../../users/entities/user.entity.js';
import { Enrollment } from '../../enrollments/entities/enrollment.entity.js';
// See enrollment-status-history.entity.ts: the dual import keeps the
// Promotion <-> PromotionUsage cycle evaluable under ESM.
import type { Promotion as PromotionType } from './promotion.entity.js';
import { Promotion } from './promotion.entity.js';
import { PromotionUsageStatus } from '../enums/promotion-usage-status.enum.js';

/**
 * One redemption of a promotion by a user.
 *
 * A usage starts as RESERVED while checkout is in progress, becomes APPLIED
 * once the enrollment is confirmed, and becomes RELEASED when the reservation
 * expires or the enrollment is cancelled. Usage limits count RESERVED and
 * APPLIED rows and ignore RELEASED rows.
 *
 * The service layer enforces limits inside a database transaction with row
 * locking so concurrent checkouts cannot exceed the configured limits.
 */
@Entity('promotion_usages')
@Check(
  'CHK_promotion_usages_discount_amount',
  `"discount_amount" >= 0`,
)
@Index('IDX_promotion_usages_promotion_status', ['promotionId', 'status'])
@Index('IDX_promotion_usages_user', ['promotionId', 'userId'])
@Index('IDX_promotion_usages_user_status', ['userId', 'status'])
@Index('IDX_promotion_usages_enrollment_id', ['enrollmentId'])
@Index('IDX_promotion_usages_promotion_reserved_at', [
  'promotionId',
  'reservedAt',
])
@Index('IDX_promotion_usages_status_reserved_at', ['status', 'reservedAt'])
@Index('IDX_promotion_usages_status_applied_at', ['status', 'appliedAt'])
@Index('UQ_promotion_usages_enrollment', ['enrollmentId'], {
  unique: true,
  where: '"enrollment_id" IS NOT NULL',
})
export class PromotionUsage {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'promotion_id', type: 'uuid' })
  promotionId: string;

  @ManyToOne(() => Promotion, (promotion) => promotion.usages, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({
    name: 'promotion_id',
    foreignKeyConstraintName: 'FK_promotion_usages_promotion',
  })
  promotion: PromotionType;

  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'user_id',
    foreignKeyConstraintName: 'FK_promotion_usages_user',
  })
  user: User;

  @Column({ name: 'enrollment_id', type: 'uuid', nullable: true })
  enrollmentId: string | null;

  @ManyToOne(() => Enrollment, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'enrollment_id',
    foreignKeyConstraintName: 'FK_promotion_usages_enrollment',
  })
  enrollment: Enrollment | null;

  @Column({
    type: 'enum',
    enum: PromotionUsageStatus,
    enumName: 'promotion_usage_status_enum',
    default: PromotionUsageStatus.RESERVED,
  })
  status: PromotionUsageStatus;

  @Column({
    name: 'discount_amount',
    type: 'numeric',
    precision: 12,
    scale: 2,
  })
  discountAmount: string;

  @Column({ name: 'reserved_at', type: 'timestamptz', nullable: true })
  reservedAt: Date | null;

  @Column({ name: 'applied_at', type: 'timestamptz', nullable: true })
  appliedAt: Date | null;

  @Column({ name: 'released_at', type: 'timestamptz', nullable: true })
  releasedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
