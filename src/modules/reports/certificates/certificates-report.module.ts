import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { CertificatesReportController } from './certificates-report.controller.js';
import { CertificatesReportService } from './certificates-report.service.js';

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
  controllers: [CertificatesReportController],
  providers: [CertificatesReportService],
  exports: [CertificatesReportService],
})
export class CertificatesReportModule {}
