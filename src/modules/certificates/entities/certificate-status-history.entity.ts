import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { CertificateStatus } from '../enums/certificate-status.enum.js';
import { Certificate } from './certificate.entity.js';

/**
 * Tracks issuance, revocation, and other status changes for a certificate.
 * Provides an immutable audit trail of certificate lifecycle events.
 */
@Entity('certificate_status_histories')
@Index('IDX_certificate_status_histories_certificate_id', ['certificateId'])
@Index('IDX_certificate_status_histories_created_at', ['createdAt'])
export class CertificateStatusHistory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'certificate_id', type: 'uuid' })
  certificateId: string;

  @ManyToOne(() => Certificate, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'certificate_id', foreignKeyConstraintName: 'FK_certificate_status_histories_certificate_id' })
  certificate: Certificate;

  @Column({
    name: 'old_status',
    type: 'enum',
    enum: CertificateStatus,
    enumName: 'certificate_status_enum',
    nullable: true,
  })
  oldStatus: CertificateStatus | null;

  @Column({
    name: 'new_status',
    type: 'enum',
    enum: CertificateStatus,
    enumName: 'certificate_status_enum',
  })
  newStatus: CertificateStatus;

  @Column({ name: 'reason', type: 'text', nullable: true })
  reason: string | null;

  @Column({ name: 'changed_by', type: 'uuid', nullable: true })
  changedBy: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
