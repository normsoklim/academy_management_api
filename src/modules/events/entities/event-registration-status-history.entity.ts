import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { EventRegistration } from './event-registration.entity.js';
import type { EventRegistration as EventRegistrationType } from './event-registration.entity.js';
import { User } from '../../users/entities/user.entity.js';
import type { User as UserType } from '../../users/entities/user.entity.js';

@Entity('event_registration_status_histories')
@Index('IDX_event_registration_history', ['registrationId', 'createdAt'])
export class EventRegistrationStatusHistory {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'registration_id', type: 'uuid' })
  registrationId: string;

  @ManyToOne(() => EventRegistration, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({
    name: 'registration_id',
    foreignKeyConstraintName: 'FK_event_registration_status_histories_registration_id',
  })
  registration: EventRegistrationType;

  @Column({ name: 'previous_status', type: 'varchar', length: 30, nullable: true })
  previousStatus: string | null;

  @Column({ name: 'new_status', type: 'varchar', length: 30 })
  newStatus: string;

  @Column({ name: 'changed_by', type: 'uuid', nullable: true })
  changedBy: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'changed_by', foreignKeyConstraintName: 'FK_event_registration_status_histories_changed_by' })
  changedByUser: UserType | null;

  @Column({ type: 'text', nullable: true })
  reason: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
