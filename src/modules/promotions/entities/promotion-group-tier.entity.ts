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

// See enrollment-status-history.entity.ts: the dual import keeps the
// Promotion <-> PromotionGroupTier cycle evaluable under ESM.
import type { Promotion as PromotionType } from './promotion.entity.js';
import { Promotion } from './promotion.entity.js';
import { DiscountType } from '../enums/discount-type.enum.js';

/**
 * One participant-count tier of a GROUP promotion.
 *
 * The administrator configures the thresholds and the discount for each tier
 * (for example 3-5 participants = 5%, 6-10 = 10%, 11+ = 15%). The pricing
 * engine selects the tier matching the number of eligible participants in a
 * grouped registration; the frontend never submits a group discount.
 */
@Entity('promotion_group_tiers')
@Check(
  'CHK_promotion_group_tiers_min_participants',
  `"min_participants" > 0`,
)
@Check(
  'CHK_promotion_group_tiers_max_participants',
  `"max_participants" IS NULL OR "max_participants" >= "min_participants"`,
)
@Check(
  'CHK_promotion_group_tiers_discount_value',
  `"discount_value" >= 0`,
)
@Index('IDX_promotion_group_tiers_promotion_quantity', [
  'promotionId',
  'minParticipants',
])
export class PromotionGroupTier {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'promotion_id', type: 'uuid' })
  promotionId: string;

  @ManyToOne(() => Promotion, (promotion) => promotion.groupTiers, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({
    name: 'promotion_id',
    foreignKeyConstraintName: 'FK_promotion_group_tiers_promotion',
  })
  promotion: PromotionType;

  @Column({ name: 'min_participants', type: 'int' })
  minParticipants: number;

  @Column({ name: 'max_participants', type: 'int', nullable: true })
  maxParticipants: number | null;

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

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
