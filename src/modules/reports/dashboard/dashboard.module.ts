import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogsModule } from '../../audit-logs/audit-logs.module.js';

import { DashboardController } from './dashboard.controller.js';
import { DashboardService } from './dashboard.service.js';

import { PermissionsModule } from '../../permissions/permissions.module.js';
import { UserRole } from '../../roles/entities/user-role.entity.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      // UserRole is required so PermissionsGuard can resolve its
      // dependencies in this module.
      UserRole,
    ]),
    PermissionsModule,
    AuditLogsModule,
  ],
  controllers: [DashboardController],
  providers: [DashboardService],
  exports: [DashboardService],
})
export class DashboardModule {}
