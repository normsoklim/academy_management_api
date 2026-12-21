import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { CourseCategory } from '../../courses/entities/course-category.entity.js';
// See enrollment-status-history.entity.ts: the dual import keeps the
// Promotion <-> PromotionCategory cycle evaluable under ESM.
import type { Promotion as PromotionType } from './promotion.entity.js';
import { Promotion } from './promotion.entity.js';

/**
 * Connects a promotion to one of the course categories it applies to.
 *
 * A promotion with no rows in this table is not restricted by category.
 */
@Entity('promotion_categories')
@Index(
  'UQ_promotion_categories_promotion_category',
  ['promotionId', 'categoryId'],
  { unique: true },
)
@Index('IDX_promotion_categories_category_id', ['categoryId'])
export class PromotionCategory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'promotion_id', type: 'uuid' })
  promotionId: string;

  @ManyToOne(() => Promotion, (promotion) => promotion.categories, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({
    name: 'promotion_id',
    foreignKeyConstraintName: 'FK_promotion_categories_promotion',
  })
  promotion: PromotionType;

  @Column({ name: 'category_id', type: 'uuid' })
  categoryId: string;

  @ManyToOne(() => CourseCategory, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'category_id',
    foreignKeyConstraintName: 'FK_promotion_categories_category',
  })
  category: CourseCategory;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
