import type { EntityManager } from 'typeorm';

import { Permission } from '../../../modules/permissions/entities/permission.entity.js';
import { RolePermission } from '../../../modules/permissions/entities/role-permission.entity.js';
import { Role } from '../../../modules/roles/entities/role.entity.js';

/**
 * Role-permission assignments specific to Events Management.
 *
 * The main role-permissions.seed.ts already assigns `events.*` to ADMIN and
 * ACADEMIC_MANAGER, which covers all event permissions. This seed adds the
 * remaining role-specific assignments:
 *   - TRAINER: events.schedules.read (view eligible event schedules)
 *   - STUDENT: already has events.read in the main seed
 */

const rolePermissionMap: Record<string, string[]> = {
  TRAINER: ['events.schedules.read'],
};

export async function seedEventRolePermissions(
  manager: EntityManager,
): Promise<void> {
  const roleRepository = manager.getRepository(Role);
  const permissionRepository = manager.getRepository(Permission);
  const rolePermissionRepository =
    manager.getRepository(RolePermission);

  const roles = await roleRepository.find();
  const permissions = await permissionRepository.find();

  const permissionByCode = new Map(
    permissions.map((permission) => [permission.code, permission]),
  );

  const existingAssignments = await rolePermissionRepository.find();

  const existingKeys = new Set(
    existingAssignments.map(
      (item) => `${item.roleId}:${item.permissionId}`,
    ),
  );

  const assignments: RolePermission[] = [];

  for (const [roleCode, patterns] of Object.entries(rolePermissionMap)) {
    const role = roles.find((item) => item.code === roleCode);

    if (!role) {
      throw new Error(`Role not found: ${roleCode}`);
    }

    for (const pattern of patterns) {
      if (pattern.endsWith('.*')) {
        const moduleName = pattern.slice(0, -2);

        permissions
          .filter((permission) => permission.module === moduleName)
          .forEach((permission) => {
            const code = permission.code;
            const key = `${role.id}:${permission.id}`;

            if (!existingKeys.has(key)) {
              assignments.push(
                rolePermissionRepository.create({
                  roleId: role.id,
                  permissionId: permission.id,
                }),
              );

              existingKeys.add(key);
            }
          });
      } else {
        const permission = permissionByCode.get(pattern);

        if (!permission) {
          throw new Error(`Permission not found: ${pattern}`);
        }

        const key = `${role.id}:${permission.id}`;

        if (!existingKeys.has(key)) {
          assignments.push(
            rolePermissionRepository.create({
              roleId: role.id,
              permissionId: permission.id,
            }),
          );

          existingKeys.add(key);
        }
      }
    }
  }

  if (assignments.length > 0) {
    await rolePermissionRepository.save(assignments);
  }

  console.log('Event role permissions seeded successfully');
}
