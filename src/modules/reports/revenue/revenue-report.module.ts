import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { RevenueReportController } from './revenue-report.controller.js';
import { RevenueReportService } from './revenue-report.service.js';

import { PermissionsModule } from '../../permissions/permissions.module.js';
import { AuditLogsModule } from '../../audit-logs/audit-logs.module.js';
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
  controllers: [RevenueReportController],
  providers: [RevenueReportService],
  exports: [RevenueReportService],
})
export class RevenueReportModule {}
