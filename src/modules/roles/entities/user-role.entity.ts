import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { User } from '../../users/entities/user.entity.js';
import { Role } from './role.entity.js';

/**
 * Assigns a role to a user. Keeps an audit trail of who assigned the role and
 * when. The unique constraint prevents the same role being granted twice.
 */
@Entity('user_roles')
@Index('UQ_user_roles_user_role', ['user', 'role'], { unique: true })
export class UserRole {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'userId' })
  user: User;

  @ManyToOne(() => Role, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'roleId' })
  role: Role;

  /**
   * Id of the user who granted this role, or null when assigned by a system
   * process. Kept as a plain UUID so the audit trail survives user deletion.
   */
  @Column({
    type: 'uuid',
    nullable: true,
  })
  assignedBy: string | null;

  @Column({
    type: 'timestamp with time zone',
    default: () => 'now()',
  })
  assignedAt: Date;

  @CreateDateColumn({
    type: 'timestamp with time zone',
  })
  createdAt: Date;

  @UpdateDateColumn({
    type: 'timestamp with time zone',
  })
  updatedAt: Date;
}