import {
  Column,
  CreateDateColumn,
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
import { Batch } from '../../batches/entities/batch.entity.js';
import { User } from '../../users/entities/user.entity.js';
import { LessonProgress } from './lesson-progress.entity.js';
import { StudentLmsAccessStatus } from '../enums/student-lms-access-status.enum.js';

/**
 * Explicit record of a student's LMS access for a specific enrollment.
 * Enrollment remains the source of truth for course registration; this table
 * records when LMS access was granted, suspended, revoked, or expired.
 */
@Entity('student_lms_access')
@Index('UQ_student_lms_access_enrollment_id', ['enrollmentId'], { unique: true })
@Index('IDX_student_lms_access_student_id', ['studentId'])
@Index('IDX_student_lms_access_batch_id', ['batchId'])
@Index('IDX_student_lms_access_status', ['status'])
export class StudentLmsAccess {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'enrollment_id', type: 'uuid' })
  enrollmentId: string;

  @ManyToOne(() => Enrollment, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'enrollment_id',
    foreignKeyConstraintName: 'FK_student_lms_access_enrollment_id',
  })
  enrollment: Enrollment;

  @Column({ name: 'student_id', type: 'uuid' })
  studentId: string;

  @ManyToOne(() => Student, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'student_id',
    foreignKeyConstraintName: 'FK_student_lms_access_student_id',
  })
  student: Student;

  @Column({ name: 'batch_id', type: 'uuid' })
  batchId: string;

  @ManyToOne(() => Batch, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'batch_id',
    foreignKeyConstraintName: 'FK_student_lms_access_batch_id',
  })
  batch: Batch;

  @Column({
    type: 'enum',
    enum: StudentLmsAccessStatus,
    enumName: 'student_lms_access_status_enum',
    default: StudentLmsAccessStatus.ACTIVE,
  })
  status: StudentLmsAccessStatus;

  @Column({ name: 'granted_at', type: 'timestamptz' })
  grantedAt: Date;

  @Column({ name: 'access_until', type: 'timestamptz', nullable: true })
  accessUntil: Date | null;

  @Column({ name: 'revoked_at', type: 'timestamptz', nullable: true })
  revokedAt: Date | null;

  @Column({ name: 'revoked_by', type: 'uuid', nullable: true })
  revokedBy: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'revoked_by',
    foreignKeyConstraintName: 'FK_student_lms_access_revoked_by',
  })
  revoker: User | null;

  @Column({ name: 'revocation_reason', type: 'text', nullable: true })
  revocationReason: string | null;

  @OneToMany(() => LessonProgress, (progress) => progress.access)
  progress: LessonProgress[];

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
