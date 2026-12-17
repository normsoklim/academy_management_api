import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { Payment } from '../../payments/entities/payment.entity.js';

/**
 * Official proof that a payment was successfully received.
 *
 * A receipt is created once, inside the payment verification transaction, and
 * snapshots the payer, amount, currency, method and reference at that moment.
 * Refunds never delete the receipt; they are recorded separately.
 */
@Entity('payment_receipts')
@Index('UQ_payment_receipts_receipt_number', ['receiptNumber'], {
  unique: true,
})
@Index('UQ_payment_receipts_payment_id', ['paymentId'], {
  unique: true,
})
export class PaymentReceipt {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'receipt_number', type: 'varchar', length: 50 })
  receiptNumber: string;

  @Column({ name: 'payment_id', type: 'uuid' })
  paymentId: string;

  @OneToOne(() => Payment, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'payment_id',
    foreignKeyConstraintName: 'FK_payment_receipts_payment',
  })
  payment: Payment;

  // Snapshot data: old receipts stay intact even if student or invoice
  // records are edited later.
  @Column({ name: 'payer_name', type: 'varchar', length: 200 })
  payerName: string;

  @Column({ name: 'amount', type: 'numeric', precision: 12, scale: 2 })
  amount: string;

  @Column({ type: 'varchar', length: 3 })
  currency: string;

  @Column({ name: 'payment_method', type: 'varchar', length: 30 })
  paymentMethod: string;

  @Column({
    name: 'transaction_reference',
    type: 'varchar',
    nullable: true,
    length: 255,
  })
  transactionReference: string | null;

  @Column({ name: 'issued_at', type: 'timestamptz' })
  issuedAt: Date;

  @Column({ name: 'pdf_url', type: 'text', nullable: true })
  pdfUrl: string | null;

  @Column({ name: 'voided_at', type: 'timestamptz', nullable: true })
  voidedAt: Date | null;

  @Column({ name: 'void_reason', type: 'text', nullable: true })
  voidReason: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
