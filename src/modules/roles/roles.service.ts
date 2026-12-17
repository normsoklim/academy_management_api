import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { Role } from './entities/role.entity.js';
import { UserRole } from './entities/user-role.entity.js';
import { User } from '../users/entities/user.entity.js';

import { CreateRoleDto } from './dto/create-role.dto.js';
import { UpdateRoleDto } from './dto/update-role.dto.js';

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
  ) {}

  // Check whether the requesting user is a Super Admin.
  private async assertSuperAdmin(actorUserId: string): Promise<void> {
    const assignment = await this.userRoleRepository.findOne({
      where: {
        userId: actorUserId,
        role: {
          code: 'SUPER_ADMIN',
          isActive: true,
        },
      },
    });

    if (!assignment) {
      throw new ForbiddenException(
        'Only Super Admin can manage roles',
      );
    }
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
  ): Promise<Role> {
    await this.assertSuperAdmin(actorUserId);

    const existing = await this.roleRepository.findOne({
      where: { code: dto.code },
    });

    if (existing) {
      throw new ConflictException('Role code already exists');
    }

    const role = this.roleRepository.create({
      name: dto.name,
      code: dto.code,
      description: dto.description ?? null,
      isSystem: false,
      isActive: true,
    });

    try {
      return await this.roleRepository.save(role);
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
  ): Promise<Role> {
    await this.assertSuperAdmin(actorUserId);

    const role = await this.findById(id);

    if (role.isSystem) {
      throw new ForbiddenException(
        'System roles cannot be modified',
      );
    }

    if (dto.code && dto.code !== role.code) {
      const duplicate = await this.roleRepository.findOne({
        where: { code: dto.code },
      });

      if (duplicate) {
        throw new ConflictException('Role code already exists');
      }
    }

    Object.assign(role, dto);

    try {
      return await this.roleRepository.save(role);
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
  ): Promise<{ message: string }> {
    await this.assertSuperAdmin(actorUserId);

    const role = await this.findById(id);

    if (role.isSystem) {
      throw new ForbiddenException(
        'System roles cannot be deactivated',
      );
    }

    const assignments = await this.userRoleRepository.count({
      where: { roleId: id },
    });

    if (assignments > 0) {
      throw new BadRequestException(
        'Remove all user assignments before deactivating this role',
      );
    }

    role.isActive = false;

    await this.roleRepository.save(role);

    return {
      message: 'Role deactivated successfully',
    };
  }

  // Assign a role to a user.
  async assignRole(
    userId: string,
    roleId: string,
    actorUserId: string,
  ): Promise<UserRole> {
    await this.assertSuperAdmin(actorUserId);

    const user = await this.userRepository.findOne({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    const role = await this.roleRepository.findOne({
      where: {
        id: roleId,
        isActive: true,
      },
    });

    if (!role) {
      throw new NotFoundException('Active role not found');
    }

    const existing = await this.userRoleRepository.findOne({
      where: {
        userId,
        roleId,
      },
    });

    if (existing) {
      throw new ConflictException(
        'User already has this role',
      );
    }

    const assignment = this.userRoleRepository.create({
      userId,
      roleId,
      assignedBy: actorUserId,
    });

    try {
      return await this.userRoleRepository.save(assignment);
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
  ): Promise<{ message: string }> {
    await this.assertSuperAdmin(actorUserId);

    const assignment = await this.userRoleRepository.findOne({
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
      const totalSuperAdmins = await this.userRoleRepository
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

    await this.userRoleRepository.remove(assignment);

    return {
      message: 'Role removed successfully',
    };
  }
}
