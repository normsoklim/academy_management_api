import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { Role } from '../../roles/entities/role.entity.js';
import type { Role as RoleType } from '../../roles/entities/role.entity.js';
import { DataScope } from '../enums/data-scope.enum.js';
import { Permission } from './permission.entity.js';
import type { Permission as PermissionType } from './permission.entity.js';

/**
 * Links a role to a permission. The unique constraint prevents the same
 * permission being attached to a role more than once.
 *
 * `onDelete: RESTRICT` on the permission relation prevents deleting a permission
 * while it is still assigned to a role; deleting a role cascades away its
 * permission links.
 */
@Entity('role_permissions')
@Index('UQ_role_permissions_role_permission', ['roleId', 'permissionId'], {
  unique: true,
})
@Index('IDX_role_permissions_permission_id', ['permissionId'])
export class RolePermission {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  roleId: string;

  @Column({ type: 'uuid' })
  permissionId: string;

  @Column({
    type: 'enum',
    enum: DataScope,
    enumName: 'role_permissions_data_scope_enum',
    default: DataScope.OWN,
  })
  dataScope: DataScope;

  @ManyToOne(() => Role, (role) => role.rolePermissions, {
    nullable: false,
    onDelete: 'CASCADE',
  })
  @JoinColumn({
    name: 'roleId',
    foreignKeyConstraintName: 'FK_role_permissions_role',
  })
  role: RoleType;

  @ManyToOne(() => Permission, (permission) => permission.rolePermissions, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({
    name: 'permissionId',
    foreignKeyConstraintName: 'FK_role_permissions_permission',
  })
  permission: PermissionType;

  @CreateDateColumn({ type: 'timestamptz' })
  assignedAt: Date;
}