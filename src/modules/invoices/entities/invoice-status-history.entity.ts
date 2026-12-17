import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { User } from '../../users/entities/user.entity.js';
import { InvoiceStatus } from '../enums/invoice-status.enum.js';
// See enrollment-status-history.entity.ts: the dual import keeps the
// Invoice <-> InvoiceStatusHistory cycle evaluable under ESM. The runtime
// class is only referenced inside the lazy relation arrow; the property
// annotation uses a type-only alias so no runtime metadata is emitted for it.
import type { Invoice as InvoiceType } from './invoice.entity.js';
import { Invoice } from './invoice.entity.js';

/**
 * Append-only audit trail of invoice status changes.
 */
@Entity('invoice_status_history')
@Index('IDX_invoice_status_history_invoice_id', ['invoiceId'])
export class InvoiceStatusHistory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'invoice_id', type: 'uuid' })
  invoiceId: string;

  @ManyToOne(() => Invoice, (invoice) => invoice.statusHistory, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({
    name: 'invoice_id',
    foreignKeyConstraintName: 'FK_invoice_status_history_invoice',
  })
  invoice: InvoiceType;

  @Column({
    name: 'old_status',
    type: 'enum',
    enum: InvoiceStatus,
    enumName: 'invoices_status_enum',
    nullable: true,
  })
  oldStatus: InvoiceStatus | null;

  @Column({
    name: 'new_status',
    type: 'enum',
    enum: InvoiceStatus,
    enumName: 'invoices_status_enum',
  })
  newStatus: InvoiceStatus;

  @Column({ name: 'changed_by', type: 'uuid', nullable: true })
  changedBy: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'changed_by',
    foreignKeyConstraintName: 'FK_invoice_status_history_changed_by',
  })
  changer: User | null;

  @Column({ type: 'text', nullable: true })
  reason: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
