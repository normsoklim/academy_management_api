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

import { EventStatus } from '../enums/event-status.enum.js';
import { EventType } from '../enums/event-type.enum.js';
import { EventVisibility } from '../enums/event-visibility.enum.js';
import { EventCategory } from './event-category.entity.js';
import type { EventCategory as EventCategoryType } from './event-category.entity.js';
import { User } from '../../users/entities/user.entity.js';
import type { User as UserType } from '../../users/entities/user.entity.js';

@Entity('events')
@Index('UQ_events_slug', ['slug'], { unique: true })
@Index('IDX_events_category_status', ['categoryId', 'status'])
@Index('IDX_events_status_start', ['status', 'eventStartAt'])
@Index('IDX_events_visibility_status', ['visibility', 'status'])
@Index('IDX_events_registration_period', ['registrationStartAt', 'registrationEndAt'])
export class Event {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'category_id', type: 'uuid', nullable: true })
  categoryId: string | null;

  @ManyToOne(() => EventCategory, { nullable: true, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'category_id', foreignKeyConstraintName: 'FK_events_category_id' })
  category: EventCategoryType | null;

  @Column({ type: 'varchar', length: 200 })
  title: string;

  @Column({ type: 'varchar', length: 220 })
  slug: string;

  @Column({ name: 'short_description', type: 'varchar', length: 500, nullable: true })
  shortDescription: string | null;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ name: 'cover_image_key', type: 'text', nullable: true })
  coverImageKey: string | null;

  @Column({ type: 'enum', enum: EventType, enumName: 'events_event_type_enum' })
  eventType: EventType;

  @Column({ type: 'enum', enum: EventVisibility, enumName: 'events_visibility_enum' })
  visibility: EventVisibility;

  @Column({
    type: 'enum',
    enum: EventStatus,
    enumName: 'events_status_enum',
    default: EventStatus.DRAFT,
  })
  status: EventStatus;

  @Column({ name: 'approval_required', type: 'boolean', default: false })
  approvalRequired: boolean;

  @Column({ name: 'capacity', type: 'integer', nullable: true })
  capacity: number | null;

  @Column({
    name: 'registration_start_at',
    type: 'timestamp with time zone',
    nullable: true,
  })
  registrationStartAt: Date | null;

  @Column({
    name: 'registration_end_at',
    type: 'timestamp with time zone',
    nullable: true,
  })
  registrationEndAt: Date | null;

  @Column({ name: 'event_start_at', type: 'timestamp with time zone' })
  eventStartAt: Date;

  @Column({ name: 'event_end_at', type: 'timestamp with time zone' })
  eventEndAt: Date;

  @Column({ name: 'venue_name', type: 'varchar', length: 200, nullable: true })
  venueName: string | null;

  @Column({ name: 'venue_address', type: 'text', nullable: true })
  venueAddress: string | null;

  @Column({ name: 'meeting_url', type: 'text', nullable: true })
  meetingUrl: string | null;

  @Column({ name: 'organizer_id', type: 'uuid', nullable: true })
  organizerId: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'organizer_id', foreignKeyConstraintName: 'FK_events_organizer_id' })
  organizer: UserType | null;

  @Column({ name: 'created_by', type: 'uuid' })
  createdBy: string;

  @Column({ name: 'updated_by', type: 'uuid', nullable: true })
  updatedBy: string | null;

  @Column({ name: 'published_at', type: 'timestamp with time zone', nullable: true })
  publishedAt: Date | null;

  @Column({ name: 'cancelled_at', type: 'timestamp with time zone', nullable: true })
  cancelledAt: Date | null;

  @Column({ name: 'cancellation_reason', type: 'text', nullable: true })
  cancellationReason: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}
