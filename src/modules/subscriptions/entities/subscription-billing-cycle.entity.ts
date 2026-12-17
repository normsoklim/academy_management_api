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

// Dual imports keep the Subscription <-> SubscriptionBillingCycle and
// SubscriptionBillingCycle <-> Invoice cycles evaluable under ESM.
import type { Subscription as SubscriptionType } from './subscription.entity.js';
import { Subscription } from './subscription.entity.js';
import { BillingCycleStatus } from '../enums/billing-cycle-status.enum.js';
import type { Invoice as InvoiceType } from '../../invoices/entities/invoice.entity.js';
import { Invoice } from '../../invoices/entities/invoice.entity.js';

@Entity('subscription_billing_cycles')
@Check('CHK_subscription_billing_period', '"period_end" > "period_start"')
@Index(
  'UQ_subscription_billing_cycles_period',
  ['subscriptionId', 'periodStart', 'periodEnd'],
  { unique: true },
)
@Index('UQ_subscription_billing_cycles_invoice', ['invoiceId'], {
  unique: true,
})
@Index('IDX_billing_cycles_status', ['status'])
export class SubscriptionBillingCycle {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'subscription_id', type: 'uuid' })
  subscriptionId: string;

  @ManyToOne(
    () => Subscription,
    (subscription) => subscription.billingCycles,
    { onDelete: 'RESTRICT' },
  )
  @JoinColumn({
    name: 'subscription_id',
    foreignKeyConstraintName: 'FK_subscription_billing_cycles_subscription',
  })
  subscription: SubscriptionType;

  @Column({ name: 'invoice_id', type: 'uuid', nullable: true })
  invoiceId: string | null;

  @ManyToOne(() => Invoice, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'invoice_id',
    foreignKeyConstraintName: 'FK_subscription_billing_cycles_invoice',
  })
  invoice: InvoiceType | null;

  @Column({ name: 'period_start', type: 'timestamptz' })
  periodStart: Date;

  @Column({ name: 'period_end', type: 'timestamptz' })
  periodEnd: Date;

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  amount: string;

  @Column({ type: 'varchar', length: 3 })
  currency: string;

  @Column({
    type: 'enum',
    enum: BillingCycleStatus,
    enumName: 'billing_cycle_status_enum',
    default: BillingCycleStatus.PENDING,
  })
  status: BillingCycleStatus;

  @Column({ name: 'attempt_count', type: 'int', default: 0 })
  attemptCount: number;

  @Column({ name: 'last_attempt_at', type: 'timestamptz', nullable: true })
  lastAttemptAt: Date | null;

  @Column({ name: 'paid_at', type: 'timestamptz', nullable: true })
  paidAt: Date | null;

  @Column({ name: 'failure_reason', type: 'text', nullable: true })
  failureReason: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
