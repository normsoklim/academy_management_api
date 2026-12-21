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

import { Course } from '../../courses/entities/course.entity.js';
import { User } from '../../users/entities/user.entity.js';
import { BatchStatus } from '../enums/batch-status.enum.js';
import { BatchTrainer } from './batch-trainer.entity.js';
import { BatchSchedule } from './batch-schedule.entity.js';
import { BatchStatusHistory } from './batch-status-history.entity.js';

/**
 * A specific class group running a course during a particular period.
 *
 * A course can have many batches (for example "Batch A" and "Batch B"), and a
 * batch has its own capacity, dates, enrollment window, price override and
 * weekly schedule. Students are attached to a batch through enrollments, which
 * belong to the Enrollment module (Step 9.5), not to this entity.
 */
@Entity('batches')
@Index('UQ_batches_batch_code', ['batchCode'], { unique: true })
@Index('IDX_batches_course_id', ['courseId'])
@Index('IDX_batches_status', ['status'])
@Index('IDX_batches_start_date', ['startDate'])
export class Batch {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'batch_code', type: 'varchar', length: 40 })
  batchCode: string;

  @Column({ name: 'course_id', type: 'uuid' })
  courseId: string;

  @ManyToOne(() => Course, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'course_id' })
  course: Course;

  @Column({ type: 'varchar', length: 150 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ name: 'start_date', type: 'date' })
  startDate: string;

  @Column({ name: 'end_date', type: 'date' })
  endDate: string;

  @Column({ name: 'enrollment_start_date', type: 'date' })
  enrollmentStartDate: string;

  @Column({ name: 'enrollment_end_date', type: 'date' })
  enrollmentEndDate: string;

  @Column({ type: 'smallint' })
  capacity: number;

  /**
   * PostgreSQL `NUMERIC` values are returned by the `pg` driver as strings.
   * Keeping the string avoids losing decimal precision through JavaScript
   * floating-point numbers.
   */
  @Column({
    type: 'numeric',
    precision: 12,
    scale: 2,
    nullable: true,
  })
  price: string | null;

  @Column({
    type: 'varchar',
    length: 3,
    default: 'USD',
  })
  currency: string;

  @Column({
    type: 'enum',
    enum: BatchStatus,
    enumName: 'batches_status_enum',
    default: BatchStatus.DRAFT,
  })
  status: BatchStatus;

  @Column({
    name: 'is_publicly_available',
    type: 'boolean',
    default: true,
  })
  isPubliclyAvailable: boolean;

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

  @OneToMany(() => BatchTrainer, (item) => item.batch)
  trainers: BatchTrainer[];

  @OneToMany(() => BatchSchedule, (item) => item.batch)
  schedules: BatchSchedule[];

  @OneToMany(() => BatchStatusHistory, (item) => item.batch)
  statusHistory: BatchStatusHistory[];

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