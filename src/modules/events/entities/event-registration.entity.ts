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

import { EventParticipantType } from '../enums/event-participant-type.enum.js';
import { EventRegistrationStatus } from '../enums/event-registration-status.enum.js';
import { Event } from './event.entity.js';
import type { Event as EventType } from './event.entity.js';
import { User } from '../../users/entities/user.entity.js';
import type { User as UserType } from '../../users/entities/user.entity.js';
import { Student } from '../../students/entities/student.entity.js';
import type { Student as StudentType } from '../../students/entities/student.entity.js';
import { Trainer } from '../../trainers/entities/trainer.entity.js';
import type { Trainer as TrainerType } from '../../trainers/entities/trainer.entity.js';

@Entity('event_registrations')
@Index('IDX_event_registrations_event_status', ['eventId', 'status'])
@Index('IDX_event_registrations_user', ['userId', 'registeredAt'])
@Index('IDX_event_registrations_waitlist', ['eventId', 'waitlistPosition'])
export class EventRegistration {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'event_id', type: 'uuid' })
  eventId: string;

  @ManyToOne(() => Event, { nullable: false, onDelete: 'RESTRICT' })
  @JoinColumn({ name: 'event_id', foreignKeyConstraintName: 'FK_event_registrations_event_id' })
  event: EventType;

  @Column({
    name: 'participant_type',
    type: 'enum',
    enum: EventParticipantType,
    enumName: 'event_registrations_participant_type_enum',
  })
  participantType: EventParticipantType;

  @Column({ name: 'user_id', type: 'uuid', nullable: true })
  userId: string | null;

  @ManyToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'user_id', foreignKeyConstraintName: 'FK_event_registrations_user_id' })
  user: UserType | null;

  @Column({ name: 'student_id', type: 'uuid', nullable: true })
  studentId: string | null;

  @ManyToOne(() => Student, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'student_id', foreignKeyConstraintName: 'FK_event_registrations_student_id' })
  student: StudentType | null;

  @Column({ name: 'trainer_id', type: 'uuid', nullable: true })
  trainerId: string | null;

  @ManyToOne(() => Trainer, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({ name: 'trainer_id', foreignKeyConstraintName: 'FK_event_registrations_trainer_id' })
  trainer: TrainerType | null;

  @Column({ name: 'full_name', type: 'varchar', length: 200 })
  fullName: string;

  @Column({ name: 'email', type: 'varchar', length: 255 })
  email: string;

  @Column({ name: 'phone_number', type: 'varchar', length: 30, nullable: true })
  phoneNumber: string | null;

  @Column({
    type: 'enum',
    enum: EventRegistrationStatus,
    enumName: 'event_registrations_status_enum',
    default: EventRegistrationStatus.PENDING,
  })
  status: EventRegistrationStatus;

  @Column({ name: 'waitlist_position', type: 'integer', nullable: true })
  waitlistPosition: number | null;

  @Column({ name: 'registration_note', type: 'text', nullable: true })
  registrationNote: string | null;

  @Column({ name: 'rejection_reason', type: 'text', nullable: true })
  rejectionReason: string | null;

  @Column({ name: 'cancellation_reason', type: 'text', nullable: true })
  cancellationReason: string | null;

  @Column({ name: 'reviewed_by', type: 'uuid', nullable: true })
  reviewedBy: string | null;

  @Column({ name: 'reviewed_at', type: 'timestamp with time zone', nullable: true })
  reviewedAt: Date | null;

  @Column({ name: 'registered_at', type: 'timestamp with time zone' })
  registeredAt: Date;

  @Column({ name: 'cancelled_at', type: 'timestamp with time zone', nullable: true })
  cancelledAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({ name: 'deleted_at', type: 'timestamptz', nullable: true })
  deletedAt: Date | null;
}
