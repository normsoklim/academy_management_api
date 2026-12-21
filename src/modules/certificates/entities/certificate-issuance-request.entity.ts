import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { CertificateIssuanceRequestStatus } from '../enums/certificate-issuance-request-status.enum.js';
import { CertificateType } from '../enums/certificate-type.enum.js';
import { Enrollment } from '../../enrollments/entities/enrollment.entity.js';
import { User } from '../../users/entities/user.entity.js';

/**
 * Tracks certificate issuance requests through the approval workflow:
 * PENDING → APPROVED → ISSUED, or PENDING → REJECTED.
 *
 * Requests provide an audit trail for who requested, who approved/rejected,
 * and why. They prevent multiple pending requests for the same enrollment.
 */
@Entity('certificate_issuance_requests')
@Index('UQ_certificate_issuance_requests_pending_enrollment', ['enrollmentId'], {
  unique: true,
  where: '"status" = \'PENDING\'',
})
@Index('IDX_certificate_issuance_requests_enrollment_id', ['enrollmentId'])
@Index('IDX_certificate_issuance_requests_status', ['status'])
@Index('IDX_certificate_issuance_requests_requested_by', ['requestedBy'])
@Index('IDX_certificate_issuance_requests_reviewed_by', ['reviewedBy'])
export class CertificateIssuanceRequest {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'enrollment_id', type: 'uuid' })
  enrollmentId: string;

  @ManyToOne(() => Enrollment, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'enrollment_id', foreignKeyConstraintName: 'FK_certificate_issuance_requests_enrollment_id' })
  enrollment: Enrollment;

  @Column({
    name: 'certificate_type',
    type: 'enum',
    enum: CertificateType,
    enumName: 'certificate_type_enum',
  })
  certificateType: CertificateType;

  @Column({
    name: 'status',
    type: 'enum',
    enum: CertificateIssuanceRequestStatus,
    enumName: 'certificate_issuance_request_status_enum',
    default: CertificateIssuanceRequestStatus.PENDING,
  })
  status: CertificateIssuanceRequestStatus;

  @Column({ name: 'requested_by', type: 'uuid' })
  requestedBy: string;

  @Column({
    name: 'requested_at',
    type: 'timestamptz',
    default: () => 'CURRENT_TIMESTAMP',
  })
  requestedAt: Date;

  @Column({ name: 'reviewed_by', type: 'uuid', nullable: true })
  reviewedBy: string | null;

  @Column({ name: 'reviewed_at', type: 'timestamptz', nullable: true })
  reviewedAt: Date | null;

  @Column({ name: 'rejection_reason', type: 'text', nullable: true })
  rejectionReason: string | null;

  @Column({ name: 'certificate_id', type: 'uuid', nullable: true })
  certificateId: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'requested_by', foreignKeyConstraintName: 'FK_certificate_issuance_requests_requested_by' })
  requester: User | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'reviewed_by', foreignKeyConstraintName: 'FK_certificate_issuance_requests_reviewed_by' })
  reviewer: User | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
