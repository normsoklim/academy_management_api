import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { EnrollmentsReportController } from './enrollments-report.controller.js';
import { EnrollmentsReportService } from './enrollments-report.service.js';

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
  controllers: [EnrollmentsReportController],
  providers: [EnrollmentsReportService],
  exports: [EnrollmentsReportService],
})
export class EnrollmentsReportModule {}
