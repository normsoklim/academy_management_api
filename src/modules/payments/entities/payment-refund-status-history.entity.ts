import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { PaymentRefund } from './payment-refund.entity.js';
import { User } from '../../users/entities/user.entity.js';
import { RefundStatus } from '../enums/refund-status.enum.js';

/**
 * Append-only audit trail of every refund status transition (requested,
 * approved, processing, completed, rejected, failed). Written in the same
 * database transaction as the refund status change.
 */
@Entity('payment_refund_status_history')
@Index('IDX_refund_status_history_refund_id', ['refundId'])
export class PaymentRefundStatusHistory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'refund_id', type: 'uuid' })
  refundId: string;

  @ManyToOne(() => PaymentRefund, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'refund_id' })
  refund: PaymentRefund;

  @Column({
    name: 'old_status',
    type: 'enum',
    enum: RefundStatus,
    enumName: 'payment_refunds_status_enum',
    nullable: true,
  })
  oldStatus: RefundStatus | null;

  @Column({
    name: 'new_status',
    type: 'enum',
    enum: RefundStatus,
    enumName: 'payment_refunds_status_enum',
  })
  newStatus: RefundStatus;

  @Column({ name: 'changed_by', type: 'uuid', nullable: true })
  changedBy: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'changed_by' })
  changer: User | null;

  @Column({ type: 'text', nullable: true })
  reason: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
