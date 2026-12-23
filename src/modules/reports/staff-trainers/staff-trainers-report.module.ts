import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { StaffTrainersReportController } from './staff-trainers-report.controller.js';
import { StaffTrainersReportService } from './staff-trainers-report.service.js';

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
  controllers: [StaffTrainersReportController],
  providers: [StaffTrainersReportService],
  exports: [StaffTrainersReportService],
})
export class StaffTrainersReportModule {}
