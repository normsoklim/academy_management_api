import {
  Check,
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

import { AttendanceStatus } from '../enums/attendance-status.enum.js';
import { Student } from '../../students/entities/student.entity.js';

/**
 * The attendance status of one student in one attendance session.
 *
 * `status` is `NULL` while the session is a draft and the trainer has not yet
 * recorded the student. `NULL` must never be counted as `ABSENT`. The unique
 * constraint on `(session_id, student_id)` guarantees each student has at most
 * one record per session.
 */
@Entity('attendance_records')
@Check(
  'CHK_attendance_records_status',
  '"status" IS NULL OR "status" IN (\'PRESENT\', \'ABSENT\', \'LATE\', \'EXCUSED\')',
)
@Index('UQ_attendance_records_session_student', ['sessionId', 'studentId'], {
  unique: true,
})
@Index('IDX_attendance_records_session_id', ['sessionId'])
@Index('IDX_attendance_records_student_id', ['studentId'])
@Index('IDX_attendance_records_session_status', ['sessionId', 'status'])
@Index('IDX_attendance_records_status', ['status'])
export class AttendanceRecord {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'session_id', type: 'uuid' })
  sessionId: string;

  @Column({ name: 'student_id', type: 'uuid' })
  studentId: string;

  @ManyToOne(() => Student, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'student_id', foreignKeyConstraintName: 'FK_attendance_records_student_id' })
  student: Student;

  @Column({
    type: 'varchar',
    length: 30,
    nullable: true,
  })
  status: AttendanceStatus | null;

  @Column({ name: 'arrival_time', type: 'timestamptz', nullable: true })
  arrivalTime: Date | null;

  @Column({ type: 'text', nullable: true })
  remarks: string | null;

  @Column({ name: 'marked_by', type: 'uuid', nullable: true })
  markedBy: string | null;

  @Column({ name: 'marked_at', type: 'timestamptz', nullable: true })
  markedAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}
