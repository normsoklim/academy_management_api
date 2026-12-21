import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { Batch } from '../../batches/entities/batch.entity.js';
// See enrollment-status-history.entity.ts: the dual import keeps the
// Promotion <-> PromotionBatch cycle evaluable under ESM.
import type { Promotion as PromotionType } from './promotion.entity.js';
import { Promotion } from './promotion.entity.js';

/**
 * Connects a promotion to one of the batches it applies to.
 *
 * A promotion with no rows in this table is not restricted by batch.
 */
@Entity('promotion_batches')
@Index('UQ_promotion_batches_promotion_batch', ['promotionId', 'batchId'], {
  unique: true,
})
@Index('IDX_promotion_batches_batch_id', ['batchId'])
export class PromotionBatch {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'promotion_id', type: 'uuid' })
  promotionId: string;

  @ManyToOne(() => Promotion, (promotion) => promotion.batches, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({
    name: 'promotion_id',
    foreignKeyConstraintName: 'FK_promotion_batches_promotion',
  })
  promotion: PromotionType;

  @Column({ name: 'batch_id', type: 'uuid' })
  batchId: string;

  @ManyToOne(() => Batch, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'batch_id',
    foreignKeyConstraintName: 'FK_promotion_batches_batch',
  })
  batch: Batch;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
