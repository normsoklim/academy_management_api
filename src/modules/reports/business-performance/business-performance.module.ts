import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { BusinessPerformanceController } from './business-performance.controller.js';
import { BusinessPerformanceService } from './business-performance.service.js';

import { AuditLogsModule } from '../../audit-logs/audit-logs.module.js';
import { PermissionsModule } from '../../permissions/permissions.module.js';
import { UserRole } from '../../roles/entities/user-role.entity.js';

import { DashboardModule } from '../dashboard/dashboard.module.js';
import { StudentsReportModule } from '../students/students-report.module.js';
import { EnrollmentsReportModule } from '../enrollments/enrollments-report.module.js';
import { RevenueReportModule } from '../revenue/revenue-report.module.js';
import { CoursesReportModule } from '../courses/courses-report.module.js';
import { MembershipsReportModule } from '../memberships/memberships-report.module.js';
import { CertificatesReportModule } from '../certificates/certificates-report.module.js';
import { LmsReportModule } from '../lms/lms-report.module.js';
import { EventsReportModule } from '../events/events-report.module.js';
import { StaffTrainersReportModule } from '../staff-trainers/staff-trainers-report.module.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      // UserRole is required so PermissionsGuard can resolve its
      // dependencies in this module.
      UserRole,
    ]),
    PermissionsModule,
    AuditLogsModule,
    DashboardModule,
    StudentsReportModule,
    EnrollmentsReportModule,
    RevenueReportModule,
    CoursesReportModule,
    MembershipsReportModule,
    CertificatesReportModule,
    LmsReportModule,
    EventsReportModule,
    StaffTrainersReportModule,
  ],
  controllers: [BusinessPerformanceController],
  providers: [BusinessPerformanceService],
  exports: [BusinessPerformanceService],
})
export class BusinessPerformanceModule {}
