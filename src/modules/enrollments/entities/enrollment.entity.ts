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

import { Student } from '../../students/entities/student.entity.js';
import { Batch } from '../../batches/entities/batch.entity.js';
import { User } from '../../users/entities/user.entity.js';
import { EnrollmentStatus } from '../enums/enrollment-status.enum.js';
import { EnrollmentSource } from '../enums/enrollment-source.enum.js';
import { EnrollmentStatusHistory } from './enrollment-status-history.entity.js';

/**
 * A student's registration in a batch, together with the price they agreed to
 * pay.
 *
 * `basePrice` and `finalPrice` are snapshotted at creation time so a later
 * change to the batch or course price never rewrites an existing agreement:
 * base 150.00 - discount 20.00 = final 130.00 stays 130.00 forever.
 *
 * Payment state is deliberately not stored here. The Payments Module owns
 * transactions and refunds; an enrollment can be confirmed while unpaid.
 */
@Entity('enrollments')
@Index('UQ_enrollments_enrollment_number', ['enrollmentNumber'], {
  unique: true,
})
@Index('IDX_enrollments_student_id', ['studentId'])
@Index('IDX_enrollments_batch_id', ['batchId'])
@Index('IDX_enrollments_status', ['status'])
export class Enrollment {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    name: 'enrollment_number',
    type: 'varchar',
    length: 50,
  })
  enrollmentNumber: string;

  @Column({ name: 'student_id', type: 'uuid' })
  studentId: string;

  @ManyToOne(() => Student, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'student_id' })
  student: Student;

  @Column({ name: 'batch_id', type: 'uuid' })
  batchId: string;

  @ManyToOne(() => Batch, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'batch_id' })
  batch: Batch;

  @Column({
    name: 'source',
    type: 'enum',
    enum: EnrollmentSource,
    enumName: 'enrollments_source_enum',
    default: EnrollmentSource.ADMIN,
  })
  source: EnrollmentSource;

  @Column({
    type: 'enum',
    enum: EnrollmentStatus,
    enumName: 'enrollments_status_enum',
    default: EnrollmentStatus.PENDING,
  })
  status: EnrollmentStatus;

  @Column({
    name: 'base_price',
    type: 'numeric',
    precision: 12,
    scale: 2,
  })
  basePrice: string;

  @Column({
    name: 'discount_amount',
    type: 'numeric',
    precision: 12,
    scale: 2,
    default: '0.00',
  })
  discountAmount: string;

  @Column({
    name: 'final_price',
    type: 'numeric',
    precision: 12,
    scale: 2,
  })
  finalPrice: string;

  @Column({ type: 'varchar', length: 3 })
  currency: string;

  /**
   * Secure, unguessable reference for public enrollment status lookup.
   * Never exposes the sequential database ID. Generated server-side on
   * enrollment creation.
   */
  @Column({
    name: 'public_reference',
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  publicReference: string | null;

  @Column({
    name: 'enrolled_at',
    type: 'timestamptz',
    default: () => 'CURRENT_TIMESTAMP',
  })
  enrolledAt: Date;

  @Column({ name: 'confirmed_at', type: 'timestamptz', nullable: true })
  confirmedAt: Date | null;

  @Column({ name: 'cancelled_at', type: 'timestamptz', nullable: true })
  cancelledAt: Date | null;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'created_by' })
  creator: User | null;

  @Column({ name: 'updated_by', type: 'uuid', nullable: true })
  updatedBy: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'updated_by' })
  updater: User | null;

  @OneToMany(
    () => EnrollmentStatusHistory,
    (history) => history.enrollment,
  )
  statusHistory: EnrollmentStatusHistory[];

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