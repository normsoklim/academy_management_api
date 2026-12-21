import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { CertificateType } from '../enums/certificate-type.enum.js';
import { CertificateStatus } from '../enums/certificate-status.enum.js';
import { Student } from '../../students/entities/student.entity.js';
import { Course } from '../../courses/entities/course.entity.js';
import { Batch } from '../../batches/entities/batch.entity.js';
import { Enrollment } from '../../enrollments/entities/enrollment.entity.js';
import { CertificateTemplate } from './certificate-template.entity.js';

/**
 * Stores each issued certificate and its verification information. Records
 * are kept for historical verification even after revocation and are never
 * physically deleted through normal application operations.
 */
@Entity('certificates')
@Index('UQ_certificates_certificate_number', ['certificateNumber'], {
  unique: true,
})
@Index('UQ_certificates_verification_code', ['verificationCode'], {
  unique: true,
})
@Index('UQ_certificates_enrollment_id', ['enrollmentId'], {
  unique: true,
  where: '"deleted_at" IS NULL',
})
@Index('IDX_certificates_student_id', ['studentId'])
@Index('IDX_certificates_course_id', ['courseId'])
@Index('IDX_certificates_batch_id', ['batchId'])
@Index('IDX_certificates_enrollment_id', ['enrollmentId'])
@Index('IDX_certificates_status', ['status'])
@Index('IDX_certificates_issued_at', ['issuedAt'])
@Index('IDX_certificates_template_id', ['templateId'])
export class Certificate {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'certificate_number', type: 'varchar', length: 50 })
  certificateNumber: string;

  @Column({ name: 'verification_code', type: 'varchar', length: 100 })
  verificationCode: string;

  @Column({ name: 'student_id', type: 'uuid' })
  studentId: string;

  @ManyToOne(() => Student, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'student_id', foreignKeyConstraintName: 'FK_certificates_student_id' })
  student: Student;

  @Column({ name: 'enrollment_id', type: 'uuid', nullable: true })
  enrollmentId: string | null;

  @ManyToOne(() => Enrollment, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'enrollment_id', foreignKeyConstraintName: 'FK_certificates_enrollment_id' })
  enrollment: Enrollment | null;

  @Column({ name: 'course_id', type: 'uuid', nullable: true })
  courseId: string | null;

  @ManyToOne(() => Course, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'course_id', foreignKeyConstraintName: 'FK_certificates_course_id' })
  course: Course | null;

  @Column({ name: 'batch_id', type: 'uuid', nullable: true })
  batchId: string | null;

  @ManyToOne(() => Batch, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'batch_id', foreignKeyConstraintName: 'FK_certificates_batch_id' })
  batch: Batch | null;

  @Column({ name: 'template_id', type: 'uuid' })
  templateId: string;

  @ManyToOne(() => CertificateTemplate, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'template_id', foreignKeyConstraintName: 'FK_certificates_template_id' })
  template: CertificateTemplate;

  @Column({ name: 'template_version', type: 'integer', nullable: false, default: 1 })
  templateVersion: number;

  @Column({ name: 'template_snapshot', type: 'jsonb', nullable: true })
  templateSnapshot: Record<string, unknown> | null;

  @Column({
    name: 'certificate_type',
    type: 'enum',
    enum: CertificateType,
    enumName: 'certificate_type_enum',
  })
  certificateType: CertificateType;

  @Column({ name: 'student_name_snapshot', type: 'varchar', length: 200 })
  studentNameSnapshot: string;

  @Column({ name: 'course_title_snapshot', type: 'varchar', length: 200 })
  courseTitleSnapshot: string;

  @Column({ name: 'batch_code_snapshot', type: 'varchar', length: 100, nullable: true })
  batchCodeSnapshot: string | null;

  @Column({ name: 'completion_date', type: 'date' })
  completionDate: Date;

  @Column({ name: 'issued_at', type: 'timestamptz' })
  issuedAt: Date;

  @Column({ name: 'issued_by', type: 'uuid' })
  issuedBy: string;

  @Column({
    name: 'status',
    type: 'enum',
    enum: CertificateStatus,
    enumName: 'certificate_status_enum',
    default: CertificateStatus.ISSUED,
  })
  status: CertificateStatus;

  @Column({ name: 'pdf_url', type: 'text', nullable: true })
  pdfUrl: string | null;

  @Column({ name: 'expires_at', type: 'timestamptz', nullable: true })
  expiresAt: Date | null;

  @Column({ name: 'revoked_at', type: 'timestamptz', nullable: true })
  revokedAt: Date | null;

  @Column({ name: 'revoked_by', type: 'uuid', nullable: true })
  revokedBy: string | null;

  @Column({ name: 'revocation_reason', type: 'text', nullable: true })
  revocationReason: string | null;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy: string | null;

  @Column({ name: 'updated_by', type: 'uuid', nullable: true })
  updatedBy: string | null;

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
