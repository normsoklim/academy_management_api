import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { RolePermission } from '../../permissions/entities/role-permission.entity.js';
import type { RolePermission as RolePermissionType } from '../../permissions/entities/role-permission.entity.js';
import { UserRole } from './user-role.entity.js';
import type { UserRole as UserRoleType } from './user-role.entity.js';

/**
 * A role groups a set of permissions. Users are assigned one or more roles and
 * inherit every permission attached to those roles.
 *
 * `isSystem` marks protected roles (e.g. SUPER_ADMIN) that administrators must
 * not be able to delete or modify accidentally.
 */
@Entity('roles')
@Index('UQ_roles_code', ['code'], { unique: true })
export class Role {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 100 })
  name: string;

  @Column({ type: 'varchar', length: 100 })
  code: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({ type: 'boolean', default: false })
  isSystem: boolean;

  @Column({ type: 'boolean', default: true })
  isActive: boolean;

  @OneToMany(() => UserRole, (userRole) => userRole.role)
  userRoles: UserRoleType[];

  @OneToMany(() => RolePermission, (rolePermission) => rolePermission.role)
  rolePermissions: RolePermissionType[];

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}