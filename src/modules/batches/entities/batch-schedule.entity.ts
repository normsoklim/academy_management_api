import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

// See batch-trainer.entity.ts: the dual import keeps the Batch <->
// BatchSchedule cycle evaluable under ESM.
import type { Batch as BatchType } from './batch.entity.js';
import { Batch } from './batch.entity.js';
import { BatchScheduleDay } from '../enums/batch-schedule-day.enum.js';

/**
 * One weekly class session of a batch. Sessions are stored individually so a
 * batch can mix days and times (for example Monday/Wednesday/Friday 18:00-20:00
 * plus Saturday 08:00-10:00).
 *
 * Times are academy-local (Asia/Phnom_Penh). If multiple campuses or time zones
 * are introduced later, store the time zone on the campus or schedule config.
 */
@Entity('batch_schedules')
@Index('IDX_batch_schedules_batch_id', ['batchId'])
export class BatchSchedule {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'batch_id', type: 'uuid' })
  batchId: string;

  @ManyToOne(() => Batch, (batch) => batch.schedules, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'batch_id' })
  batch: BatchType;

  @Column({
    type: 'enum',
    enum: BatchScheduleDay,
    enumName: 'batch_schedules_day_enum',
  })
  day: BatchScheduleDay;

  @Column({ name: 'start_time', type: 'time' })
  startTime: string;

  @Column({ name: 'end_time', type: 'time' })
  endTime: string;

  @Column({ name: 'room_name', type: 'varchar', length: 100, nullable: true })
  roomName: string | null;

  @Column({ name: 'location_note', type: 'varchar', length: 255, nullable: true })
  locationNote: string | null;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}