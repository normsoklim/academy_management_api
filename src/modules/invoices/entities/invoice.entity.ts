import {
  Check,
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
import { Student } from '../../students/entities/student.entity.js';
import { StudentMembership } from '../../memberships/entities/student-membership.entity.js';
import { Subscription } from '../../subscriptions/entities/subscription.entity.js';
import { User } from '../../users/entities/user.entity.js';
import { InvoiceStatus } from '../enums/invoice-status.enum.js';
import { InvoiceItem } from './invoice-item.entity.js';
import { InvoiceStatusHistory } from './invoice-status-history.entity.js';

/**
 * A student's bill for exactly one billing subject and billing purpose.
 *
 * An invoice records what is owed. Payments record money actually received,
 * and receipts prove successful payments. The outstanding balance is derived
 * from successful payments and refunds rather than stored on this table.
 *
 * A billing subject is exactly one of an enrollment (course fee), a student
 * membership (membership fee), or a subscription (recurring service fee). The
 * check constraint enforces that, and the partial unique indexes prevent
 * duplicate invoices per subject/period while allowing other subject types to
 * use the same purpose.
 */
@Entity('invoices')
@Check(
  'CHK_invoice_billing_subject',
  `(
    ("enrollment_id" IS NOT NULL AND "student_membership_id" IS NULL AND "subscription_id" IS NULL)
    OR
    ("enrollment_id" IS NULL AND "student_membership_id" IS NOT NULL AND "subscription_id" IS NULL)
    OR
    ("enrollment_id" IS NULL AND "student_membership_id" IS NULL AND "subscription_id" IS NOT NULL)
  )`,
)
@Index('UQ_invoices_invoice_number', ['invoiceNumber'], { unique: true })
@Index('UQ_invoice_enrollment_purpose', ['enrollmentId', 'billingPurpose'], {
  unique: true,
  where: '"enrollment_id" IS NOT NULL',
})
@Index(
  'UQ_invoice_membership_purpose',
  ['studentMembershipId', 'billingPurpose'],
  {
    unique: true,
    where: '"student_membership_id" IS NOT NULL',
  },
)
@Index(
  'UQ_invoice_subscription_period',
  ['subscriptionId', 'billingPeriodStart', 'billingPeriodEnd'],
  {
    unique: true,
    where: '"subscription_id" IS NOT NULL',
  },
)
@Index('IDX_invoices_enrollment_id', ['enrollmentId'])
@Index('IDX_invoices_student_id', ['studentId'])
@Index('IDX_invoices_student_membership_id', ['studentMembershipId'])
@Index('IDX_invoices_subscription_id', ['subscriptionId'])
@Index('IDX_invoices_status', ['status'])
@Index('IDX_invoices_due_date', ['dueDate'])
export class Invoice {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'invoice_number', type: 'varchar', length: 50 })
  invoiceNumber: string;

  @Column({ name: 'enrollment_id', type: 'uuid', nullable: true })
  enrollmentId: string | null;

  @ManyToOne(() => Enrollment, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'enrollment_id',
    foreignKeyConstraintName: 'FK_invoices_enrollment',
  })
  enrollment: Enrollment | null;

  @Column({ name: 'student_id', type: 'uuid', nullable: true })
  studentId: string | null;

  @ManyToOne(() => Student, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'student_id',
    foreignKeyConstraintName: 'FK_invoices_student',
  })
  student: Student | null;

  @Column({ name: 'student_membership_id', type: 'uuid', nullable: true })
  studentMembershipId: string | null;

  @ManyToOne(() => StudentMembership, {
    nullable: true,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({
    name: 'student_membership_id',
    foreignKeyConstraintName: 'FK_invoices_student_membership',
  })
  studentMembership: StudentMembership | null;

  @Column({ name: 'subscription_id', type: 'uuid', nullable: true })
  subscriptionId: string | null;

  @ManyToOne(() => Subscription, {
    nullable: true,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({
    name: 'subscription_id',
    foreignKeyConstraintName: 'FK_invoices_subscription',
  })
  subscription: Subscription | null;

  @Column({ name: 'billing_period_start', type: 'timestamptz', nullable: true })
  billingPeriodStart: Date | null;

  @Column({ name: 'billing_period_end', type: 'timestamptz', nullable: true })
  billingPeriodEnd: Date | null;

  @Column({
    name: 'billing_purpose',
    type: 'varchar',
    length: 50,
    default: 'enrollment_fee',
  })
  billingPurpose: string;

  @Column({
    type: 'enum',
    enum: InvoiceStatus,
    enumName: 'invoices_status_enum',
    default: InvoiceStatus.DRAFT,
  })
  status: InvoiceStatus;

  // Snapshot of the customer information when the invoice is created.
  @Column({ name: 'bill_to_name', type: 'varchar', length: 200 })
  billToName: string;

  @Column({
    name: 'bill_to_email',
    type: 'varchar',
    nullable: true,
    length: 255,
  })
  billToEmail: string | null;

  @Column({
    name: 'bill_to_phone',
    type: 'varchar',
    nullable: true,
    length: 30,
  })
  billToPhone: string | null;

  @Column({ name: 'invoice_date', type: 'date' })
  invoiceDate: string;

  @Column({ name: 'due_date', type: 'date', nullable: true })
  dueDate: string | null;

  @Column({ type: 'varchar', length: 3, default: 'USD' })
  currency: string;

  @Column({
    type: 'numeric',
    precision: 12,
    scale: 2,
    default: 0,
  })
  subtotal: string;

  @Column({
    name: 'discount_amount',
    type: 'numeric',
    precision: 12,
    scale: 2,
    default: 0,
  })
  discountAmount: string;

  @Column({
    name: 'tax_amount',
    type: 'numeric',
    precision: 12,
    scale: 2,
    default: 0,
  })
  taxAmount: string;

  @Column({
    name: 'total_amount',
    type: 'numeric',
    precision: 12,
    scale: 2,
  })
  totalAmount: string;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'created_by',
    foreignKeyConstraintName: 'FK_invoices_created_by',
  })
  creator: User | null;

  @Column({ name: 'issued_at', type: 'timestamptz', nullable: true })
  issuedAt: Date | null;

  @Column({ name: 'voided_at', type: 'timestamptz', nullable: true })
  voidedAt: Date | null;

  @Column({ name: 'voided_by', type: 'uuid', nullable: true })
  voidedBy: string | null;

  @Column({ name: 'void_reason', type: 'text', nullable: true })
  voidReason: string | null;

  @OneToMany(() => InvoiceItem, (item) => item.invoice)
  items: InvoiceItem[];

  @OneToMany(
    () => InvoiceStatusHistory,
    (history) => history.invoice,
  )
  statusHistory: InvoiceStatusHistory[];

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
