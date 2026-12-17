import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

// See enrollment-status-history.entity.ts / batch-status-history.entity.ts: the
// dual import keeps the Payment <-> PaymentStatusHistory cycle evaluable under
// ESM. The runtime class is only referenced inside the lazy relation arrow;
// the property annotation uses a type-only alias so no runtime metadata is
// emitted for it.
import type { Payment as PaymentType } from './payment.entity.js';
import { Payment } from './payment.entity.js';
import { User } from '../../users/entities/user.entity.js';
import { PaymentStatus } from '../enums/payment-status.enum.js';

/**
 * Append-only audit trail of every payment status transition.
 *
 * Written in the same database transaction as the status change so the history
 * can never diverge from the payment row.
 */
@Entity('payment_status_history')
@Index('IDX_payment_status_history_payment_id', ['paymentId'])
export class PaymentStatusHistory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'payment_id', type: 'uuid' })
  paymentId: string;

  @ManyToOne(() => Payment, (payment) => payment.statusHistory, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({ name: 'payment_id' })
  payment: PaymentType;

  @Column({
    name: 'old_status',
    type: 'enum',
    enum: PaymentStatus,
    enumName: 'payments_status_enum',
    nullable: true,
  })
  oldStatus: PaymentStatus | null;

  @Column({
    name: 'new_status',
    type: 'enum',
    enum: PaymentStatus,
    enumName: 'payments_status_enum',
  })
  newStatus: PaymentStatus;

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
