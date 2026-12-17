import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { REQUIRED_PERMISSIONS_KEY } from '../decorators/require-permissions.decorator.js';
import { UserRole } from '../../roles/entities/user-role.entity.js';

interface AuthenticatedRequest {
  user?: {
    id: string;
  };
}

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,

    @InjectRepository(UserRole)
    private readonly userRoleRepository: Repository<UserRole>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredPermissions =
      this.reflector.getAllAndOverride<string[]>(
        REQUIRED_PERMISSIONS_KEY,
        [context.getHandler(), context.getClass()],
      );

    // No permission metadata means no additional permission check.
    if (!requiredPermissions || requiredPermissions.length === 0) {
      return true;
    }

    const request = context
      .switchToHttp()
      .getRequest<AuthenticatedRequest>();

    const userId = request.user?.id;

    if (!userId) {
      throw new UnauthorizedException(
        'Authenticated user information is missing.',
      );
    }

    // Load permissions through the user's active role assignments.
    const permissionRows = await this.userRoleRepository
      .createQueryBuilder('userRole')
      .innerJoin(
        'userRole.role',
        'role',
        'role.isActive = :active',
        { active: true },
      )
      .innerJoin('role.rolePermissions', 'rolePermission')
      .innerJoin('rolePermission.permission', 'permission')
      .select('permission.code', 'code')
      .where('userRole.userId = :userId', { userId })
      .getRawMany<{ code: string }>();

    const userPermissions = new Set(
      permissionRows.map((row) => row.code),
    );

    // Every required permission must be present.
    const hasAllPermissions = requiredPermissions.every((permission) =>
      userPermissions.has(permission),
    );

    if (!hasAllPermissions) {
      throw new ForbiddenException(
        'You do not have permission to perform this action.',
      );
    }

    return true;
  }
}
