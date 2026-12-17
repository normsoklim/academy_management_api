import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';

import { Role } from './entities/role.entity.js';
import { UserRole } from './entities/user-role.entity.js';
import { User } from '../users/entities/user.entity.js';

import { CreateRoleDto } from './dto/create-role.dto.js';
import { UpdateRoleDto } from './dto/update-role.dto.js';
import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import type { AuditRequestInfo } from '../../common/request-info.js';

/** PostgreSQL error code for a unique-constraint violation. */
const UNIQUE_VIOLATION = '23505';

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as { code?: unknown }).code === UNIQUE_VIOLATION
  );
}

@Injectable()
export class RolesService {
  constructor(
    @InjectRepository(Role)
    private readonly roleRepository: Repository<Role>,

    @InjectRepository(UserRole)
    private readonly userRoleRepository: Repository<UserRole>,

    @InjectRepository(User)
    private readonly userRepository: Repository<User>,

    private readonly dataSource: DataSource,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  // Check whether the requesting user is a Super Admin.
  private async assertSuperAdmin(
    actorUserId: string,
    manager?: EntityManager,
  ): Promise<void> {
    const repository = manager
      ? manager.getRepository(UserRole)
      : this.userRoleRepository;

    const assignment = await repository.findOne({
      where: {
        userId: actorUserId,
        role: {
          code: 'SUPER_ADMIN',
          isActive: true,
        },
      },
    });

    if (!assignment) {
      throw new ForbiddenException('Only Super Admin can manage roles');
    }
  }

  private snapshotRole(role: Role): Record<string, unknown> {
    return {
      name: role.name,
      code: role.code,
      description: role.description ?? null,
      isActive: role.isActive,
      isSystem: role.isSystem,
    };
  }

  // Get all roles.
  async findAll(): Promise<Role[]> {
    return this.roleRepository.find({
      order: {
        createdAt: 'DESC',
      },
    });
  }

  // Get role by ID.
  async findById(id: string): Promise<Role> {
    const role = await this.roleRepository.findOne({
      where: { id },
    });

    if (!role) {
      throw new NotFoundException('Role not found');
    }

    return role;
  }

  // Find a role by its unique code.
  async findByCode(code: string): Promise<Role | null> {
    return this.roleRepository.findOne({
      where: { code },
    });
  }

  // Create a new custom role.
  async create(
    dto: CreateRoleDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Role> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        await this.assertSuperAdmin(actorUserId, manager);

        const roleRepository = manager.getRepository(Role);

        const existing = await roleRepository.findOne({
          where: { code: dto.code },
        });

        if (existing) {
          throw new ConflictException('Role code already exists');
        }

        const role = roleRepository.create({
          name: dto.name,
          code: dto.code,
          description: dto.description ?? null,
          isSystem: false,
          isActive: true,
        });

        const savedRole = await roleRepository.save(role);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'ROLE_CREATED',
            entityType: 'ROLE',
            entityId: savedRole.id,
            description: 'Role created.',
            newValues: this.snapshotRole(savedRole),
            ...requestInfo,
          },
          manager,
        );

        return savedRole;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Role code already exists');
      }

      throw error;
    }
  }

  // Update an existing custom role.
  async update(
    id: string,
    dto: UpdateRoleDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<Role> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        await this.assertSuperAdmin(actorUserId, manager);

        const roleRepository = manager.getRepository(Role);

        const role = await roleRepository.findOne({
          where: { id },
        });

        if (!role) {
          throw new NotFoundException('Role not found');
        }

        if (role.isSystem) {
          throw new ForbiddenException(
            'System roles cannot be modified',
          );
        }

        if (dto.code && dto.code !== role.code) {
          const duplicate = await roleRepository.findOne({
            where: { code: dto.code },
          });

          if (duplicate) {
            throw new ConflictException('Role code already exists');
          }
        }

        const oldValues = this.snapshotRole(role);

        Object.assign(role, dto);

        const savedRole = await roleRepository.save(role);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'ROLE_UPDATED',
            entityType: 'ROLE',
            entityId: savedRole.id,
            description: 'Role updated.',
            oldValues,
            newValues: this.snapshotRole(savedRole),
            ...requestInfo,
          },
          manager,
        );

        return savedRole;
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new ConflictException('Role code already exists');
      }

      throw error;
    }
  }

  // Deactivate a role instead of permanently deleting it.
  async deactivate(
    id: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<{ message: string }> {
    return this.dataSource.transaction(async (manager) => {
      await this.assertSuperAdmin(actorUserId, manager);

      const roleRepository = manager.getRepository(Role);
      const userRoleRepository = manager.getRepository(UserRole);

      const role = await roleRepository.findOne({
        where: { id },
      });

      if (!role) {
        throw new NotFoundException('Role not found');
      }

      if (role.isSystem) {
        throw new ForbiddenException(
          'System roles cannot be deactivated',
        );
      }

      const assignments = await userRoleRepository.count({
        where: { roleId: id },
      });

      if (assignments > 0) {
        throw new BadRequestException(
          'Remove all user assignments before deactivating this role',
        );
      }

      const oldValues = this.snapshotRole(role);

      role.isActive = false;

      const savedRole = await roleRepository.save(role);

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'ROLE_DEACTIVATED',
          entityType: 'ROLE',
          entityId: id,
          description: 'Role deactivated.',
          oldValues,
          newValues: this.snapshotRole(savedRole),
          ...requestInfo,
        },
        manager,
      );

      return {
        message: 'Role deactivated successfully',
      };
    });
  }

  // Assign a role to a user.
  async assignRole(
    userId: string,
    roleId: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<UserRole> {
    try {
      return await this.dataSource.transaction(async (manager) => {
        await this.assertSuperAdmin(actorUserId, manager);

        const userRepository = manager.getRepository(User);
        const roleRepository = manager.getRepository(Role);
        const userRoleRepository = manager.getRepository(UserRole);

        const user = await userRepository.findOne({
          where: { id: userId },
        });

        if (!user) {
          throw new NotFoundException('User not found');
        }

        const role = await roleRepository.findOne({
          where: {
            id: roleId,
            isActive: true,
          },
        });

        if (!role) {
          throw new NotFoundException('Active role not found');
        }

        const existing = await userRoleRepository.findOne({
          where: {
            userId,
            roleId,
          },
        });

        if (existing) {
          throw new ConflictException('User already has this role');
        }

        const assignment = userRoleRepository.create({
          userId,
          roleId,
          assignedBy: actorUserId,
        });

        const savedAssignment = await userRoleRepository.save(assignment);

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'ROLE_ASSIGNED',
            entityType: 'USER_ROLE',
            entityId: savedAssignment.id,
            description: 'Role assigned to user.',
            oldValues: null,
            newValues: {
              userId,
              roleId,
              roleCode: role.code,
            },
            ...requestInfo,
          },
          manager,
        );

        return savedAssignment;
      });
    } catch (error) {
      // The database unique constraint guards against simultaneous requests.
      if (isUniqueViolation(error)) {
        throw new ConflictException('User already has this role');
      }

      throw error;
    }
  }

  // Retrieve roles assigned to a user.
  async findUserRoles(userId: string): Promise<UserRole[]> {
    const user = await this.userRepository.findOne({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    return this.userRoleRepository.find({
      where: {
        userId,
        role: {
          isActive: true,
        },
      },
      relations: {
        role: true,
      },
      order: {
        assignedAt: 'DESC',
      },
    });
  }

  // Remove a role assignment.
  async removeRole(
    userId: string,
    roleId: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ): Promise<{ message: string }> {
    return this.dataSource.transaction(async (manager) => {
      await this.assertSuperAdmin(actorUserId, manager);

      const userRoleRepository = manager.getRepository(UserRole);

      const assignment = await userRoleRepository.findOne({
        where: {
          userId,
          roleId,
        },
        relations: {
          role: true,
        },
      });

      if (!assignment) {
        throw new NotFoundException('Role assignment not found');
      }

      if (assignment.role.code === 'SUPER_ADMIN') {
        const totalSuperAdmins = await userRoleRepository
          .createQueryBuilder('userRole')
          .innerJoin('userRole.role', 'role')
          .where('role.code = :code', {
            code: 'SUPER_ADMIN',
          })
          .andWhere('role.isActive = :active', {
            active: true,
          })
          .getCount();

        if (totalSuperAdmins <= 1) {
          throw new BadRequestException(
            'Cannot remove the last Super Admin',
          );
        }
      }

      const oldValues = {
        userId,
        roleId,
        roleCode: assignment.role.code,
      };
      const assignmentId = assignment.id;

      await userRoleRepository.remove(assignment);

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'ROLE_REMOVED',
          entityType: 'USER_ROLE',
          entityId: assignmentId,
          description: 'Role removed from user.',
          oldValues,
          newValues: null,
          ...requestInfo,
        },
        manager,
      );

      return {
        message: 'Role removed successfully',
      };
    });
  }
}
