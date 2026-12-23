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

import { AttendanceSessionStatus } from '../enums/attendance-session-status.enum.js';

/**
 * A single attendance session for a class.
 *
 * One session exists per batch on a given session date. Trainers open a session
 * to record attendance for the students enrolled in that batch. The session
 * starts as `draft` (incomplete records allowed) and becomes `submitted` once
 * every eligible student has a status.
 */
@Entity('attendance_sessions')
@Check('CHK_attendance_sessions_time', '"end_time" > "start_time"')
@Check(
  'CHK_attendance_sessions_status',
  '"status" IN (\'DRAFT\', \'SUBMITTED\', \'LOCKED\', \'CANCELLED\')',
)
@Index('UQ_attendance_sessions_batch_date', ['batchId', 'sessionDate'], {
  unique: true,
})
@Index('IDX_attendance_sessions_batch_id', ['batchId'])
@Index('IDX_attendance_sessions_course_id', ['courseId'])
@Index('IDX_attendance_sessions_trainer_id', ['trainerId'])
@Index('IDX_attendance_sessions_session_date', ['sessionDate'])
@Index('IDX_attendance_sessions_status', ['status'])
export class AttendanceSession {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'batch_id', type: 'uuid' })
  batchId: string;

  @Column({ name: 'course_id', type: 'uuid', nullable: true })
  courseId: string | null;

  @Column({ name: 'trainer_id', type: 'uuid', nullable: true })
  trainerId: string | null;

  @Column({ name: 'session_title', type: 'varchar', length: 255, nullable: true })
  sessionTitle: string | null;

  @Column({ name: 'session_date', type: 'date' })
  sessionDate: string;

  @Column({ name: 'start_time', type: 'timestamptz', nullable: true })
  startTime: Date | null;

  @Column({ name: 'end_time', type: 'timestamptz', nullable: true })
  endTime: Date | null;

  @Column({
    type: 'varchar',
    length: 30,
    default: AttendanceSessionStatus.DRAFT,
  })
  status: AttendanceSessionStatus;

  @Column({ type: 'text', nullable: true })
  notes: string | null;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy: string | null;

  @Column({ name: 'submitted_by', type: 'uuid', nullable: true })
  submittedBy: string | null;

  @Column({ name: 'submitted_at', type: 'timestamptz', nullable: true })
  submittedAt: Date | null;

  @Column({ name: 'locked_at', type: 'timestamptz', nullable: true })
  lockedAt: Date | null;

  @Column({ name: 'updated_by', type: 'uuid', nullable: true })
  updatedBy: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}
