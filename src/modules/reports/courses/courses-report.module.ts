import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { CoursesReportController } from './courses-report.controller.js';
import { CoursesReportService } from './courses-report.service.js';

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
  controllers: [CoursesReportController],
  providers: [CoursesReportService],
  exports: [CoursesReportService],
})
export class CoursesReportModule {}
