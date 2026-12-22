import {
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

import { EventAnnouncementStatus } from '../enums/event-announcement-status.enum.js';
import { EventAnnouncementAudience } from '../enums/event-announcement-audience.enum.js';
import { Event } from './event.entity.js';
import type { Event as EventType } from './event.entity.js';
import { User } from '../../users/entities/user.entity.js';
import type { User as UserType } from '../../users/entities/user.entity.js';

@Entity('event_announcements')
@Index('IDX_event_announcements_event_status', ['eventId', 'status', 'publishedAt'])
export class EventAnnouncement {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'event_id', type: 'uuid' })
  eventId: string;

  @ManyToOne(() => Event, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'event_id', foreignKeyConstraintName: 'FK_event_announcements_event_id' })
  event: EventType;

  @Column({ type: 'varchar', length: 200 })
  title: string;

  @Column({ type: 'text' })
  message: string;

  @Column({
    name: 'audience',
    type: 'enum',
    enum: EventAnnouncementAudience,
    enumName: 'event_announcements_audience_enum',
  })
  audience: EventAnnouncementAudience;

  @Column({
    type: 'enum',
    enum: EventAnnouncementStatus,
    enumName: 'event_announcements_status_enum',
    default: EventAnnouncementStatus.DRAFT,
  })
  status: EventAnnouncementStatus;

  @Column({ name: 'published_by', type: 'uuid', nullable: true })
  publishedBy: string | null;

  @Column({ name: 'published_at', type: 'timestamp with time zone', nullable: true })
  publishedAt: Date | null;

  @Column({ name: 'created_by', type: 'uuid' })
  createdBy: string;

  @Column({ name: 'updated_by', type: 'uuid', nullable: true })
  updatedBy: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}
