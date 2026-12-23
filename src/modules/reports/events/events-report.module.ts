import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { EventsReportController } from './events-report.controller.js';
import { EventsReportService } from './events-report.service.js';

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
  controllers: [EventsReportController],
  providers: [EventsReportService],
  exports: [EventsReportService],
})
export class EventsReportModule {}
