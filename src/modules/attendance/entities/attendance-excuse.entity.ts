import {
  Check,
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { ExcuseStatus } from '../enums/excuse-status.enum.js';

/**
 * A student's absence excuse request and its approval workflow.
 *
 * A student (or their guardian) requests an excuse for a missed class tied to
 * a specific attendance record. An authorized staff member approves or rejects
 * it. When approved, the linked attendance record is updated to `EXCUSED` and
 * the change is audited.
 */
@Entity('attendance_excuses')
@Check(
  'CHK_attendance_excuses_status',
  '"status" IN (\'PENDING\', \'APPROVED\', \'REJECTED\', \'CANCELLED\')',
)
@Index('IDX_attendance_excuses_student_created', ['studentId', 'createdAt'])
@Index('IDX_attendance_excuses_status_created', ['status', 'createdAt'])
@Index('IDX_attendance_excuses_record_id', ['attendanceRecordId'])
export class AttendanceExcuse {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'attendance_record_id', type: 'uuid' })
  attendanceRecordId: string;

  @Column({ name: 'student_id', type: 'uuid' })
  studentId: string;

  @Column({ type: 'text' })
  reason: string;

  @Column({
    name: 'evidence_file_key',
    type: 'varchar',
    length: 500,
    nullable: true,
  })
  evidenceFileKey: string | null;

  @Column({
    type: 'varchar',
    length: 30,
    default: ExcuseStatus.PENDING,
  })
  status: ExcuseStatus;

  @Column({ name: 'reviewed_by', type: 'uuid', nullable: true })
  reviewedBy: string | null;

  @Column({ name: 'reviewed_at', type: 'timestamptz', nullable: true })
  reviewedAt: Date | null;

  @Column({ name: 'review_note', type: 'text', nullable: true })
  reviewNote: string | null;

  @Column({ name: 'requested_by', type: 'uuid' })
  requestedBy: string;

  @Column({ name: 'requested_at', type: 'timestamptz', default: () => 'CURRENT_TIMESTAMP' })
  requestedAt: Date;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}
