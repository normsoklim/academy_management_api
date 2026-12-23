import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { LmsReportController } from './lms-report.controller.js';
import { LmsReportService } from './lms-report.service.js';

import { AuditLogsModule } from '../../audit-logs/audit-logs.module.js';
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
  controllers: [LmsReportController],
  providers: [LmsReportService],
  exports: [LmsReportService],
})
export class LmsReportModule {}
