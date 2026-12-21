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
import { StudentGender } from '../enums/student-gender.enum.js';
import { StudentStatus } from '../enums/student-status.enum.js';
import { StudentRegistrationSource } from '../enums/student-registration-source.enum.js';

/**
 * Academy-specific student profile. Kept separate from `users` so a student
 * can be registered before a login account exists, and linked later.
 *
 * The unique index on `user_id` enforces the zero-or-one relationship between
 * a login account and a student profile at the database level. PostgreSQL
 * allows multiple NULL values in a unique index, so unlinked students are
 * unaffected.
 */
@Entity('students')
@Index('UQ_students_student_code', ['studentCode'], { unique: true })
@Index('UQ_students_user_id', ['userId'], { unique: true })
@Index('IDX_students_status', ['status'])
@Index('IDX_students_name', ['firstName', 'lastName'])
export class Student {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    name: 'student_code',
    type: 'varchar',
    length: 30,
  })
  studentCode: string;

  @Column({
    name: 'user_id',
    type: 'uuid',
    nullable: true,
  })
  userId: string | null;

  @OneToOne(() => User, { nullable: true, onDelete: 'SET NULL' })
  @JoinColumn({
    name: 'user_id',
    foreignKeyConstraintName: 'FK_students_user_id',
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
    enumName: 'students_gender_enum',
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
    name: 'organization',
    type: 'varchar',
    length: 200,
    nullable: true,
  })
  organization: string | null;

  @Column({
    name: 'position',
    type: 'varchar',
    length: 200,
    nullable: true,
  })
  position: string | null;

  @Column({
    name: 'registration_source',
    type: 'enum',
    enum: StudentRegistrationSource,
    enumName: 'students_registration_source_enum',
    default: StudentRegistrationSource.ADMIN,
  })
  registrationSource: StudentRegistrationSource;

  @Column({
    name: 'is_guest',
    type: 'boolean',
    default: false,
  })
  isGuest: boolean;

  @Column({
    name: 'guardian_name',
    type: 'varchar',
    length: 200,
    nullable: true,
  })
  guardianName: string | null;

  @Column({
    name: 'guardian_phone',
    type: 'varchar',
    length: 30,
    nullable: true,
  })
  guardianPhone: string | null;

  @Column({
    name: 'guardian_relationship',
    type: 'varchar',
    length: 50,
    nullable: true,
  })
  guardianRelationship: string | null;

  @Column({
    type: 'enum',
    enum: StudentStatus,
    enumName: 'students_status_enum',
    default: StudentStatus.ACTIVE,
  })
  status: StudentStatus;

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
