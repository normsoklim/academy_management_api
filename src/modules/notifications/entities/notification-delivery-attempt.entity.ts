import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';

import {
  NotificationAttemptStatus,
} from '../common/enums/notification.enums.js';

import { NotificationDelivery as _NotificationDelivery, type NotificationDelivery } from './notification-delivery.entity.js';

@Entity('notification_delivery_attempts')
@Unique(['deliveryId', 'attemptNumber'])
export class NotificationDeliveryAttempt {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'delivery_id', type: 'uuid' })
  deliveryId: string;

  @ManyToOne(
    () => _NotificationDelivery,
    (delivery) => delivery.deliveryAttempts,
    { onDelete: 'RESTRICT' },
  )
  @JoinColumn({ name: 'delivery_id' })
  delivery: NotificationDelivery;

  @Column({ name: 'attempt_number', type: 'int' })
  attemptNumber: number;

  @Column({ type: 'varchar', length: 20 })
  status: NotificationAttemptStatus;

  @Column({
    name: 'provider_message_id',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  providerMessageId: string | null;

  @Column({ name: 'error_code', type: 'varchar', length: 100, nullable: true })
  errorCode: string | null;

  @Column({ name: 'error_message', type: 'text', nullable: true })
  errorMessage: string | null;

  @Column({ name: 'attempted_at', type: 'timestamptz' })
  attemptedAt: Date;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
