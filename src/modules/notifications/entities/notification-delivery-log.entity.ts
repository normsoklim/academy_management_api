import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  ManyToOne,
  JoinColumn,
  CreateDateColumn,
  Index,
} from 'typeorm';

import { Notification } from './notification.entity.js';
import type { Notification as NotificationType } from './notification.entity.js';

@Entity('notification_delivery_logs')
@Index('IDX_notification_delivery_logs_notification_id', ['notificationId'])
@Index('IDX_notification_delivery_logs_channel', ['channel'])
@Index('IDX_notification_delivery_logs_status', ['status'])
export class NotificationDeliveryLog {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'notification_id', type: 'uuid' })
  notificationId: string;

  @ManyToOne(() => Notification, { nullable: false, onDelete: 'CASCADE' })
  @JoinColumn({
    name: 'notification_id',
    foreignKeyConstraintName: 'FK_notification_delivery_logs_notification_id',
  })
  notification: NotificationType;

  @Column({
    type: 'enum',
    enum: 'in_app,email',
    enumName: 'notification_delivery_log_channel_enum',
  })
  channel: string;

  @Column({
    type: 'enum',
    enum: 'pending,sent,failed',
    enumName: 'notification_delivery_log_status_enum',
    default: 'pending',
  })
  status: string;

  @Column({ type: 'text', nullable: true })
  errorMessage: string | null;

  @Column({ name: 'sent_at', type: 'timestamptz', nullable: true })
  sentAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
