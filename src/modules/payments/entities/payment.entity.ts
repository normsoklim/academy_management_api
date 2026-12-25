import {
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

import { Enrollment } from '../../enrollments/entities/enrollment.entity.js';
import { Invoice } from '../../invoices/entities/invoice.entity.js';
import { Student } from '../../students/entities/student.entity.js';
import { User } from '../../users/entities/user.entity.js';
import { PaymentMethod } from '../enums/payment-method.enum.js';
import { PaymentProvider } from '../enums/payment-provider.enum.js';
import { PaymentStatus } from '../enums/payment-status.enum.js';
import { PaymentStatusHistory } from './payment-status-history.entity.js';
import { PaymentRefund } from './payment-refund.entity.js';

/**
 * An individual payment transaction against an enrollment.
 *
 * One enrollment can have many payments (installments). The enrollment table
 * deliberately does not store a paidAmount: the authoritative totals are
 * derived from these rows (see PaymentsService.getFinancialTotals and
 * getBalance) so partial payments, pending reservations and refunds all stay
 * consistent.
 *
 * Only trusted backend operations (accountant verification or a signed provider
 * webhook) may transition a payment to SUCCEEDED. The frontend never submits a
 * status when creating a payment; new payments are always PENDING.
 */
@Entity('payments')
@Index('UQ_payments_payment_number', ['paymentNumber'], { unique: true })
@Index('UQ_payments_receipt_number', ['receiptNumber'], { unique: true })
@Index('IDX_payments_enrollment_id', ['enrollmentId'])
@Index('IDX_payments_student_id', ['studentId'])
@Index('IDX_payments_invoice_id', ['invoiceId'])
@Index('IDX_payments_status', ['status'])
@Index('IDX_payments_created_at', ['createdAt'])
export class Payment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'payment_number', type: 'varchar', length: 50 })
  paymentNumber: string;

  /**
   * @deprecated Kept temporarily for backward compatibility. New receipts
   * live in payment_receipts; when a payment has a receipt, this legacy
   * column mirrors the same receipt number instead of generating another one.
   */
  @Column({
    name: 'receipt_number',
    type: 'varchar',
    length: 50,
    nullable: true,
  })
  receiptNumber: string | null;

  /**
   * The enrollment this payment belongs to. Null for membership (and other
   * non-enrollment) payments, which are tied to an invoice instead.
   */
  @Column({ name: 'enrollment_id', type: 'uuid', nullable: true })
  enrollmentId: string | null;

  @ManyToOne(() => Enrollment, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'enrollment_id' })
  enrollment: Enrollment | null;

  /**
   * The student who paid. Copied from the invoice so receipts and data-scope
   * checks work for both enrollment and membership payments.
   */
  @Column({ name: 'student_id', type: 'uuid', nullable: true })
  studentId: string | null;

  @ManyToOne(() => Student, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'student_id',
    foreignKeyConstraintName: 'FK_payments_student',
  })
  student: Student | null;

  /**
   * The invoice this payment settles. Nullable only for legacy payments
   * created before invoices existed; new invoice-based payments require it.
   */
  @Column({ name: 'invoice_id', type: 'uuid', nullable: true })
  invoiceId: string | null;

  @ManyToOne(() => Invoice, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'invoice_id',
    foreignKeyConstraintName: 'FK_payments_invoice',
  })
  invoice: Invoice | null;

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  amount: string;

  @Column({ type: 'varchar', length: 3 })
  currency: string;

  @Column({
    type: 'enum',
    enum: PaymentMethod,
    enumName: 'payments_method_enum',
  })
  method: PaymentMethod;

  /**
   * The provider (company/processor) that handled this payment. Kept separate
   * from `method` so the same channel (e.g. khqr) can be attributed to the
   * correct processor: aba_payway, bakong, or manual (cash/bank transfer).
   */
  @Column({
    name: 'provider',
    type: 'enum',
    enum: PaymentProvider,
    enumName: 'payments_provider_enum',
    default: PaymentProvider.MANUAL,
  })
  provider: PaymentProvider;

  @Column({
    type: 'enum',
    enum: PaymentStatus,
    enumName: 'payments_status_enum',
    default: PaymentStatus.PENDING,
  })
  status: PaymentStatus;

  @Column({
    name: 'transaction_reference',
    type: 'varchar',
    length: 150,
    nullable: true,
  })
  transactionReference: string | null;

  /**
   * Bakong KHQR MD5 hash. Used to verify transaction status via Bakong's
   * check_transaction_by_md5 API. Stored when the QR is generated so the
   * scheduled job can poll Bakong for payment status updates.
   */
  @Column({ name: 'bakong_md5', type: 'varchar', length: 255, nullable: true })
  bakongMd5: string | null;

  /**
   * QR code expiration timestamp. After this time the payment is marked
   * EXPIRED and automatic verification stops.
   */
  @Column({ name: 'expires_at', type: 'timestamptz', nullable: true })
  expiresAt: Date | null;

  /**
   * Timestamp when the payment was confirmed as PAID by Bakong verification.
   */
  @Column({ name: 'paid_at', type: 'timestamptz', nullable: true })
  paidAt: Date | null;

  /**
   * Unique Bakong transaction hash returned by check_transaction_by_md5.
   * Constrained unique to prevent duplicate crediting of the same payment.
   */
  @Column({ name: 'transaction_hash', type: 'varchar', length: 255, nullable: true })
  transactionHash: string | null;

  /**
   * The merchant Bakong account that should receive the funds. Used to
   * validate that data.toAccountId matches the expected receiver.
   */
  @Column({ name: 'receiver_account_id', type: 'varchar', length: 255, nullable: true })
  receiverAccountId: string | null;

  @Column({ name: 'proof_url', type: 'text', nullable: true })
  proofUrl: string | null;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({
    name: 'idempotency_key',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  idempotencyKey: string | null;

  @Column({ name: 'received_at', type: 'timestamptz', nullable: true })
  receivedAt: Date | null;

  @Column({ name: 'verified_at', type: 'timestamptz', nullable: true })
  verifiedAt: Date | null;

  @Column({ name: 'verified_by', type: 'uuid', nullable: true })
  verifiedBy: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'verified_by' })
  verifier: User | null;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'created_by' })
  creator: User | null;

  @OneToMany(() => PaymentStatusHistory, (history) => history.payment)
  statusHistory: PaymentStatusHistory[];

  @OneToMany(() => PaymentRefund, (refund) => refund.payment)
  refunds: PaymentRefund[];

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
