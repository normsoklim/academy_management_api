import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { ExportsController } from './exports.controller.js';
import { ReportExportService } from './services/report-export.service.js';
import { ReportDataService } from './services/report-data.service.js';
import { ExcelExportGenerator } from './generators/excel-export.generator.js';
import { CsvExportGenerator } from './generators/csv-export.generator.js';
import { PdfExportGenerator } from './generators/pdf-export.generator.js';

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
import { BusinessPerformanceModule } from '../business-performance/business-performance.module.js';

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
    BusinessPerformanceModule,
    AuditLogsModule,
  ],
  controllers: [ExportsController],
  providers: [
    ReportExportService,
    ReportDataService,
    ExcelExportGenerator,
    CsvExportGenerator,
    PdfExportGenerator,
  ],
  exports: [ReportExportService],
})
export class ExportsModule {}
