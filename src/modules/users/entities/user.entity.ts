import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { UserRole } from '../../roles/entities/user-role.entity.js';
import type { UserRole as UserRoleType } from '../../roles/entities/user-role.entity.js';

export enum UserStatus {
  ACTIVE = 'active',
  INACTIVE = 'inactive',
  SUSPENDED = 'suspended',
}

@Entity('users')
@Index('UQ_users_email', ['email'], { unique: true })
@Index('UQ_users_google_id', ['googleId'], { unique: true })
@Index('UQ_users_microsoft_id', ['microsoftId'], { unique: true })
export class User {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({
    type: 'varchar',
    length: 150,
  })
  firstName: string;

  @Column({
    type: 'varchar',
    length: 150,
  })
  lastName: string;

  @Column({
    type: 'varchar',
    length: 255,
  })
  email: string;

  @Column({
    type: 'varchar',
    length: 255,
    nullable: true,
    select: false,
  })
  passwordHash: string | null;

  @Column({
    type: 'varchar',
    length: 30,
    nullable: true,
  })
  phone: string | null;

  @Column({
    type: 'enum',
    enum: UserStatus,
    enumName: 'users_status_enum',
    default: UserStatus.ACTIVE,
  })
  status: UserStatus;

  @Column({
    type: 'boolean',
    default: false,
  })
  isEmailVerified: boolean;

  @Column({
    type: 'boolean',
    default: false,
  })
  mustChangePassword: boolean;

  @Column({
    type: 'timestamp with time zone',
    nullable: true,
  })
  lastLoginAt: Date | null;

  @Column({
    type: 'varchar',
    length: 255,
    nullable: true,
    select: false,
  })
  emailVerificationCodeHash: string | null;

  @Column({
    type: 'timestamp with time zone',
    nullable: true,
  })
  emailVerificationExpiresAt: Date | null;

  @Column({
    type: 'int',
    default: 0,
  })
  emailVerificationAttempts: number;

  @Column({
    type: 'timestamp with time zone',
    nullable: true,
  })
  emailVerificationSentAt: Date | null;

  @Column({
    type: 'varchar',
    length: 255,
    nullable: true,
    select: false,
  })
  passwordResetCodeHash: string | null;

  @Column({
    type: 'timestamp with time zone',
    nullable: true,
  })
  passwordResetExpiresAt: Date | null;

  @Column({
    type: 'int',
    default: 0,
  })
  passwordResetAttempts: number;

  @Column({
    type: 'timestamp with time zone',
    nullable: true,
  })
  passwordResetSentAt: Date | null;

  @Column({
    type: 'varchar',
    length: 255,
    nullable: true,
    select: false,
  })
  googleId: string | null;

  @Column({
    type: 'varchar',
    length: 255,
    nullable: true,
    select: false,
  })
  microsoftId: string | null;

  @OneToMany(() => UserRole, (userRole) => userRole.user)
  userRoles: UserRoleType[];

  @CreateDateColumn({
    type: 'timestamp with time zone',
  })
  createdAt: Date;

  @UpdateDateColumn({
    type: 'timestamp with time zone',
  })
  updatedAt: Date;

  @DeleteDateColumn({
    type: 'timestamp with time zone',
    nullable: true,
  })
  deletedAt: Date | null;
}
