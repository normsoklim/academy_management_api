import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { User } from '../../users/entities/user.entity.js';
import type { User as UserType } from '../../users/entities/user.entity.js';
import { Role } from './role.entity.js';
import type { Role as RoleType } from './role.entity.js';

/**
 * Assigns a role to a user. Keeps an audit trail of who assigned the role and
 * when. The unique constraint prevents the same role being granted twice.
 *
 * `onDelete: RESTRICT` on the role relation prevents deleting a role while users
 * are still assigned to it; deleting a user cascades away their assignments.
 */
@Entity('user_roles')
@Index('UQ_user_roles_user_role', ['userId', 'roleId'], {
  unique: true,
})
@Index('IDX_user_roles_role_id', ['roleId'])
export class UserRole {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @Column({ type: 'uuid' })
  roleId: string;

  /**
   * Id of the user who granted this role, or null when assigned by a system
   * process. Kept as a plain UUID so the audit trail survives user deletion.
   */
  @Column({ type: 'uuid', nullable: true })
  assignedBy: string | null;

  @ManyToOne(() => User, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({
    name: 'userId',
    foreignKeyConstraintName: 'FK_user_roles_user',
  })
  user: UserType;

  @ManyToOne(() => Role, (role) => role.userRoles, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({
    name: 'roleId',
    foreignKeyConstraintName: 'FK_user_roles_role',
  })
  role: RoleType;

  @CreateDateColumn({ type: 'timestamptz' })
  assignedAt: Date;
}