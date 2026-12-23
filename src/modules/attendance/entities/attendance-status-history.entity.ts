import {
  Check,
  Column,
  CreateDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { AttendanceStatus } from '../enums/attendance-status.enum.js';
import { AttendanceActionType } from '../enums/attendance-action-type.enum.js';

/**
 * Immutable history of every attendance status change.
 *
 * A row is written whenever a student's status changes (including the initial
 * `NULL -> status` write when a draft record is first marked), so trainers and
 * auditors can see who changed what, when, and why. History records are
 * append-only and must never be updated or deleted.
 */
@Entity('attendance_status_histories')
@Check(
  'CHK_attendance_status_histories_previous_status',
  '"previous_status" IS NULL OR "previous_status" IN (\'PRESENT\', \'ABSENT\', \'LATE\', \'EXCUSED\')',
)
@Check(
  'CHK_attendance_status_histories_new_status',
  '"new_status" IS NULL OR "new_status" IN (\'PRESENT\', \'ABSENT\', \'LATE\', \'EXCUSED\')',
)
@Check(
  'CHK_attendance_status_histories_action_type',
  '"action_type" IN (\'INITIAL_MARK\', \'BULK_MARK\', \'INDIVIDUAL_UPDATE\', \'CORRECTION\', \'EXCUSE_APPROVED\', \'ADMIN_UPDATE\')',
)
@Index('IDX_attendance_history_record_created', [
  'attendanceRecordId',
  'createdAt',
])
@Index('IDX_attendance_history_changed_by', ['changedBy'])
export class AttendanceStatusHistory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'attendance_record_id', type: 'uuid' })
  attendanceRecordId: string;

  @Column({
    name: 'previous_status',
    type: 'varchar',
    length: 30,
    nullable: true,
  })
  previousStatus: AttendanceStatus | null;

  @Column({
    name: 'new_status',
    type: 'varchar',
    length: 30,
    nullable: true,
  })
  newStatus: AttendanceStatus | null;

  @Column({
    name: 'action_type',
    type: 'varchar',
    length: 40,
  })
  actionType: AttendanceActionType;

  @Column({ type: 'text', nullable: true })
  reason: string | null;

  @Column({ name: 'changed_by', type: 'uuid' })
  changedBy: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
