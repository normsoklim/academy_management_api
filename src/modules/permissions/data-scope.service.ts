import {
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { UserRole } from '../roles/entities/user-role.entity.js';
import { DataScope } from './enums/data-scope.enum.js';

@Injectable()
export class DataScopeService {
  constructor(
    @InjectRepository(UserRole)
    private readonly userRoleRepository: Repository<UserRole>,
  ) {}

  private readonly scopePriority: Record<DataScope, number> = {
    [DataScope.OWN]: 1,
    [DataScope.ASSIGNED]: 2,
    [DataScope.ALL]: 3,
  };

  async getEffectiveScope(
    userId: string,
    permissionCode: string,
  ): Promise<DataScope | null> {
    const rows = await this.userRoleRepository
      .createQueryBuilder('userRole')
      .innerJoin('userRole.role', 'role')
      .innerJoin('role.rolePermissions', 'rolePermission')
      .innerJoin('rolePermission.permission', 'permission')
      .select('rolePermission.dataScope', 'dataScope')
      .where('userRole.userId = :userId', { userId })
      .andWhere('role.isActive = :active', { active: true })
      .andWhere('permission.code = :permissionCode', {
        permissionCode,
      })
      .getRawMany<{ dataScope: DataScope }>();

    if (rows.length === 0) {
      return null;
    }

    return rows.reduce((highest, current) => {
      return this.scopePriority[current.dataScope] >
        this.scopePriority[highest]
        ? current.dataScope
        : highest;
    }, rows[0].dataScope);
  }

  async requireScope(
    userId: string,
    permissionCode: string,
  ): Promise<DataScope> {
    const scope = await this.getEffectiveScope(
      userId,
      permissionCode,
    );

    if (!scope) {
      throw new ForbiddenException(
        'You do not have permission to access this resource.',
      );
    }

    return scope;
  }
}
