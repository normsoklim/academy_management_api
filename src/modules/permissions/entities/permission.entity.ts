import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  OneToMany,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { RolePermission } from './role-permission.entity.js';
import type { RolePermission as RolePermissionType } from './role-permission.entity.js';

/**
 * A single atomic action, named `module.action` (for example `students.create`).
 * Permissions are attached to roles; users inherit them through their roles.
 *
 * The `code` is the field used by authorization checks (for example
 * `@RequirePermissions('students.create')`).
 */
@Entity('permissions')
@Index('UQ_permissions_code', ['code'], { unique: true })
export class Permission {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 150 })
  name: string;

  @Column({ type: 'varchar', length: 150 })
  code: string;

  @Column({ type: 'varchar', length: 100 })
  module: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @OneToMany(() => RolePermission, (rolePermission) => rolePermission.permission)
  rolePermissions: RolePermissionType[];

  @CreateDateColumn({ type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ type: 'timestamptz' })
  updatedAt: Date;
}