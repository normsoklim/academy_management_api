import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  JoinColumn,
  OneToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { User } from '../../users/entities/user.entity.js';
import type { User as UserType } from '../../users/entities/user.entity.js';
import { StudentGender } from '../../students/enums/student-gender.enum.js';
import { TrainerStatus } from '../enums/trainer-status.enum.js';
import { TrainerEmploymentType } from '../enums/trainer-employment-type.enum.js';

/**
 * Academy trainer profile. A trainer can be registered before a login account
 * exists and linked to one later.
 *
 * The unique index on `user_id` enforces the zero-or-one relationship between
 * a login account and a trainer profile at the database level. PostgreSQL
 * allows multiple NULL values in a unique index, so unlinked trainers are
 * unaffected.
 */
@Entity('trainers')
@Index('UQ_trainers_trainer_code', ['trainerCode'], { unique: true })
@Index('UQ_trainers_user_id', ['userId'], { unique: true })
@Index('IDX_trainers_status', ['status'])
@Index('IDX_trainers_name', ['firstName', 'lastName'])
export class Trainer {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    name: 'trainer_code',
    type: 'varchar',
    length: 30,
  })
  trainerCode: string;

  @Column({
    name: 'user_id',
    type: 'uuid',
    nullable: true,
  })
  userId: string | null;

  @OneToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'user_id',
    foreignKeyConstraintName: 'FK_trainers_user_id',
  })
  user: UserType | null;

  @Column({
    name: 'first_name',
    type: 'varchar',
    length: 100,
  })
  firstName: string;

  @Column({
    name: 'last_name',
    type: 'varchar',
    length: 100,
  })
  lastName: string;

  @Column({
    type: 'enum',
    enum: StudentGender,
    enumName: 'trainers_gender_enum',
    nullable: true,
  })
  gender: StudentGender | null;

  @Column({
    name: 'date_of_birth',
    type: 'date',
    nullable: true,
  })
  dateOfBirth: string | null;

  @Column({
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  email: string | null;

  @Column({
    type: 'varchar',
    length: 30,
    nullable: true,
  })
  phone: string | null;

  @Column({
    type: 'text',
    nullable: true,
  })
  address: string | null;

  @Column({
    type: 'varchar',
    length: 200,
    nullable: true,
  })
  qualification: string | null;

  @Column({
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  specialization: string | null;

  @Column({
    name: 'experience_years',
    type: 'smallint',
    default: 0,
  })
  experienceYears: number;

  @Column({
    type: 'text',
    nullable: true,
  })
  bio: string | null;

  @Column({
    name: 'employment_type',
    type: 'enum',
    enum: TrainerEmploymentType,
    enumName: 'trainers_employment_type_enum',
    default: TrainerEmploymentType.FULL_TIME,
  })
  employmentType: TrainerEmploymentType;

  @Column({
    name: 'hire_date',
    type: 'date',
    nullable: true,
  })
  hireDate: string | null;

  @Column({
    type: 'enum',
    enum: TrainerStatus,
    enumName: 'trainers_status_enum',
    default: TrainerStatus.ACTIVE,
  })
  status: TrainerStatus;

  @Column({
    type: 'text',
    nullable: true,
  })
  notes: string | null;

  @Column({
    name: 'created_by',
    type: 'uuid',
    nullable: true,
  })
  createdBy: string | null;

  @Column({
    name: 'updated_by',
    type: 'uuid',
    nullable: true,
  })
  updatedBy: string | null;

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
