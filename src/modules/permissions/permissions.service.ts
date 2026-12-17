import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';

import { Permission } from './entities/permission.entity.js';
import { RolePermission } from './entities/role-permission.entity.js';
import { Role } from '../roles/entities/role.entity.js';
import { UserRole } from '../roles/entities/user-role.entity.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import type { AuditRequestInfo } from '../../common/request-info.js';

@Injectable()
export class PermissionsService {
  constructor(
    @InjectRepository(Permission)
    private readonly permissionRepository: Repository<Permission>,

    @InjectRepository(RolePermission)
    private readonly rolePermissionRepository: Repository<RolePermission>,

    @InjectRepository(Role)
    private readonly roleRepository: Repository<Role>,

    @InjectRepository(UserRole)
    private readonly userRoleRepository: Repository<UserRole>,

    private readonly dataSource: DataSource,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  // Only Super Admin can modify role permissions.
  private async assertSuperAdmin(userId: string): Promise<void> {
    const assignment = await this.userRoleRepository.findOne({
      where: {
        userId,
        role: {
          code: 'SUPER_ADMIN',
          isActive: true,
        },
      },
      relations: {
        role: true,
      },
    });

    if (!assignment) {
      throw new ForbiddenException(
        'Only Super Admin can manage permissions.',
      );
    }
  }

  // Get all permissions.
  async findAll(): Promise<Permission[]> {
    return this.permissionRepository.find({
      order: {
        module: 'ASC',
        code: 'ASC',
      },
    });
  }

  // Find a permission by id.
  async findById(id: string): Promise<Permission | null> {
    return this.permissionRepository.findOne({
      where: { id },
    });
  }

  // Find a permission by its unique code.
  async findByCode(code: string): Promise<Permission | null> {
    return this.permissionRepository.findOne({
      where: { code },
    });
  }

  // Get distinct permission modules.
  async findModules(): Promise<string[]> {
    const rows = await this.permissionRepository
      .createQueryBuilder('permission')
      .select('DISTINCT permission.module', 'module')
      .orderBy('permission.module', 'ASC')
      .getRawMany<{ module: string }>();

    return rows.map((row) => row.module);
  }

  // Get permissions assigned to a role.
  async findRolePermissions(roleId: string) {
    const role = await this.roleRepository.findOne({
      where: { id: roleId },
    });

    if (!role) {
      throw new NotFoundException('Role not found.');
    }

    const assignments = await this.rolePermissionRepository.find({
      where: { roleId },
      relations: {
        permission: true,
      },
      order: {
        permission: {
          module: 'ASC',
          code: 'ASC',
        },
      },
    });

    return {
      role: {
        id: role.id,
        name: role.name,
        code: role.code,
      },
      permissions: assignments.map((assignment) => assignment.permission),
    };
  }

  // Assign multiple permissions to a role.
  async assignPermissions(
    actorUserId: string,
    roleId: string,
    permissionIds: string[],
    requestInfo: AuditRequestInfo = {},
  ) {
    await this.assertSuperAdmin(actorUserId);

    const role = await this.roleRepository.findOne({
      where: {
        id: roleId,
        isActive: true,
      },
    });

    if (!role) {
      throw new NotFoundException('Active role not found.');
    }

    const permissions = await this.permissionRepository.find({
      where: {
        id: In(permissionIds),
      },
    });

    if (permissions.length !== permissionIds.length) {
      throw new BadRequestException(
        'One or more permission IDs are invalid.',
      );
    }

    const permissionById = new Map(
      permissions.map((permission) => [permission.id, permission]),
    );

    await this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(RolePermission);

      const existing = await repository.find({
        where: {
          roleId,
          permissionId: In(permissionIds),
        },
      });

      const existingIds = new Set(
        existing.map((assignment) => assignment.permissionId),
      );

      const addedIds = permissionIds.filter(
        (permissionId) => !existingIds.has(permissionId),
      );

      if (addedIds.length === 0) {
        return;
      }

      // Insert only missing assignments.
      // PostgreSQL ON CONFLICT avoids duplicate-key errors.
      await repository
        .createQueryBuilder()
        .insert()
        .into(RolePermission)
        .values(
          addedIds.map((permissionId) => ({
            roleId,
            permissionId,
          })),
        )
        .orIgnore()
        .execute();

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'PERMISSIONS_ASSIGNED',
          entityType: 'ROLE',
          entityId: roleId,
          description: 'Permissions assigned to role.',
          oldValues: null,
          newValues: {
            roleId,
            roleCode: role.code,
            permissionIds: addedIds,
            permissionCodes: addedIds
              .map((permissionId) => permissionById.get(permissionId)?.code)
              .filter((code): code is string => code !== undefined),
          },
          ...requestInfo,
        },
        manager,
      );
    });

    return this.findRolePermissions(roleId);
  }

  // Remove one permission from a role.
  async removePermission(
    actorUserId: string,
    roleId: string,
    permissionId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    await this.assertSuperAdmin(actorUserId);

    return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(RolePermission);

      const assignment = await repository.findOne({
        where: {
          roleId,
          permissionId,
        },
        relations: {
          role: true,
          permission: true,
        },
      });

      if (!assignment) {
        throw new NotFoundException(
          'This permission is not assigned to the role.',
        );
      }

      const oldValues = {
        roleId,
        roleCode: assignment.role?.code ?? null,
        permissionId,
        permissionCode: assignment.permission?.code ?? null,
      };
      const assignmentId = assignment.id;

      await repository.remove(assignment);

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'PERMISSION_REMOVED',
          entityType: 'ROLE_PERMISSION',
          entityId: assignmentId,
          description: 'Permission removed from role.',
          oldValues,
          newValues: null,
          ...requestInfo,
        },
        manager,
      );

      return {
        message: 'Permission removed from role successfully.',
      };
    });
  }
}
