import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
  Index,
} from 'typeorm';

import {
  NotificationCategory,
  NotificationChannel,
} from '../../common/enums/notification.enums.js';

export enum NotificationScheduleStatus {
  PENDING = 'PENDING',
  PROCESSING = 'PROCESSING',
  COMPLETED = 'COMPLETED',
  FAILED = 'FAILED',
  CANCELLED = 'CANCELLED',
}

@Entity('notification_schedules')
@Index(['status', 'scheduledAt'])
@Index(['userId', 'scheduledAt'])
@Index(['idempotencyKey'], { unique: true })
export class NotificationSchedule {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @Column({ name: 'template_key', type: 'varchar', length: 100 })
  templateKey: string;

  @Column({ type: 'varchar', length: 50 })
  category: NotificationCategory;

  @Column({ name: 'event_key', type: 'varchar', length: 100 })
  eventKey: string;

  @Column({ type: 'varchar', length: 20 })
  channel: NotificationChannel;

  @Column({
    name: 'template_data',
    type: 'jsonb',
    default: {},
  })
  templateData: Record<string, unknown>;

  @Column({ name: 'scheduled_at', type: 'timestamptz' })
  scheduledAt: Date;

  @Column({
    type: 'varchar',
    length: 20,
    default: NotificationScheduleStatus.PENDING,
  })
  status: NotificationScheduleStatus;

  @Column({
    name: 'notification_id',
    type: 'uuid',
    nullable: true,
  })
  notificationId: string | null;

  @Column({
    name: 'idempotency_key',
    type: 'varchar',
    length: 255,
    unique: true,
  })
  idempotencyKey: string;

  @Column({ type: 'integer', default: 0 })
  attempts: number;

  @Column({ name: 'last_error', type: 'text', nullable: true })
  lastError: string | null;

  @Column({
    name: 'processed_at',
    type: 'timestamptz',
    nullable: true,
  })
  processedAt: Date | null;

  @Column({
    name: 'cancelled_at',
    type: 'timestamptz',
    nullable: true,
  })
  cancelledAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;
}
