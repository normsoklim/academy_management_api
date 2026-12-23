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

import { User } from '../../users/entities/user.entity.js';
import type { User as UserType } from '../../users/entities/user.entity.js';

import {
  NotificationCategory,
  NotificationPriority,
} from '../common/enums/notification.enums.js';

import { NotificationDelivery } from './notification-delivery.entity.js';

@Entity('notifications')
@Index(['userId', 'createdAt'])
@Index(['userId', 'category', 'createdAt'])
export class Notification {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId: string;

  @ManyToOne(() => User, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'user_id' })
  user: UserType;

  @Column({
    type: 'varchar',
    length: 50,
  })
  category: NotificationCategory;

  @Column({
    name: 'event_key',
    type: 'varchar',
    length: 100,
  })
  eventKey: string;

  @Column({ type: 'varchar', length: 255 })
  title: string;

  @Column({ type: 'text' })
  message: string;

  @Column({ type: 'jsonb', nullable: true })
  data: Record<string, unknown> | null;

  @Column({
    name: 'action_url',
    type: 'varchar',
    length: 500,
    nullable: true,
  })
  actionUrl: string | null;

  @Column({
    type: 'varchar',
    length: 20,
    default: NotificationPriority.NORMAL,
  })
  priority: NotificationPriority;

  @OneToMany(
    () => NotificationDelivery,
    (delivery) => delivery.notification,
  )
  deliveries: NotificationDelivery[];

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
