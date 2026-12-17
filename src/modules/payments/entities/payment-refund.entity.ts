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
// Payment <-> PaymentRefund cycle evaluable under ESM. The runtime class is
// only referenced inside the lazy relation arrow; the property annotation uses
// a type-only alias so no runtime metadata is emitted for it.
import type { Payment as PaymentType } from './payment.entity.js';
import { Payment } from './payment.entity.js';
import { User } from '../../users/entities/user.entity.js';
import { RefundStatus } from '../enums/refund-status.enum.js';

/**
 * A refund against a successful payment. Refunds are separate transactions:
 * the original payment amount is never edited to simulate a refund, and a
 * payment can have multiple partial refunds as long as the total successful
 * refunds never exceed the original payment amount (enforced in
 * RefundsService.create under an enrollment row lock).
 */
@Entity('payment_refunds')
@Index('UQ_payment_refunds_refund_number', ['refundNumber'], {
  unique: true,
})
@Index('IDX_payment_refunds_payment_id', ['paymentId'])
@Index('IDX_payment_refunds_status', ['status'])
export class PaymentRefund {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'refund_number', type: 'varchar', length: 50 })
  refundNumber: string;

  @Column({ name: 'payment_id', type: 'uuid' })
  paymentId: string;

  @ManyToOne(() => Payment, (payment) => payment.refunds, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'payment_id' })
  payment: PaymentType;

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  amount: string;

  @Column({ type: 'text' })
  reason: string;

  @Column({
    type: 'enum',
    enum: RefundStatus,
    enumName: 'payment_refunds_status_enum',
    default: RefundStatus.PENDING,
  })
  status: RefundStatus;

  @Column({
    name: 'transaction_reference',
    type: 'varchar',
    length: 150,
    nullable: true,
  })
  transactionReference: string | null;

  @Column({ name: 'requested_by', type: 'uuid' })
  requestedBy: string;

  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'requested_by' })
  requester: User;

  @Column({ name: 'approved_by', type: 'uuid', nullable: true })
  approvedBy: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'approved_by' })
  approver: User | null;

  @Column({ name: 'processed_at', type: 'timestamptz', nullable: true })
  processedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
