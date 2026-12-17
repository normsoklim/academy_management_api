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
// Invoice <-> InvoiceItem cycle evaluable under ESM. The runtime class is only
// referenced inside the lazy relation arrow; the property annotation uses a
// type-only alias so no runtime metadata is emitted for it.
import type { Invoice as InvoiceType } from './invoice.entity.js';
import { Invoice } from './invoice.entity.js';

/**
 * A single charge line on an invoice.
 *
 * Items preserve the description and price agreed when the invoice was
 * issued. A later change to the course or batch price never rewrites them.
 */
@Entity('invoice_items')
@Index('IDX_invoice_items_invoice_id', ['invoiceId'])
export class InvoiceItem {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'invoice_id', type: 'uuid' })
  invoiceId: string;

  @ManyToOne(() => Invoice, (invoice) => invoice.items, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({
    name: 'invoice_id',
    foreignKeyConstraintName: 'FK_invoice_items_invoice',
  })
  invoice: InvoiceType;

  @Column({ type: 'varchar', length: 255 })
  description: string;

  @Column({ type: 'numeric', precision: 12, scale: 2 })
  quantity: string;

  @Column({
    name: 'unit_price',
    type: 'numeric',
    precision: 12,
    scale: 2,
  })
  unitPrice: string;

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
    name: 'line_total',
    type: 'numeric',
    precision: 12,
    scale: 2,
  })
  lineTotal: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
