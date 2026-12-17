import { forwardRef, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Permission } from './entities/permission.entity.js';
import { RolePermission } from './entities/role-permission.entity.js';
import { Role } from '../roles/entities/role.entity.js';
import { UserRole } from '../roles/entities/user-role.entity.js';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';

import { PermissionsService } from './permissions.service.js';
import { PermissionsController } from './permissions.controller.js';
import { PermissionsGuard } from './guards/permissions.guard.js';
import { DataScopeService } from './data-scope.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Permission,
      RolePermission,
      Role,
      UserRole,
    ]),
    forwardRef(() => AuditLogsModule),
  ],
  controllers: [PermissionsController],
  providers: [PermissionsService, PermissionsGuard, DataScopeService],
  exports: [PermissionsService, PermissionsGuard, DataScopeService],
})
export class PermissionsModule {}
