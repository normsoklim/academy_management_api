import { Module } from '@nestjs/common';

import { DashboardModule } from './dashboard/dashboard.module.js';
import { StudentsReportModule } from './students/students-report.module.js';
import { EnrollmentsReportModule } from './enrollments/enrollments-report.module.js';
import { RevenueReportModule } from './revenue/revenue-report.module.js';
import { CoursesReportModule } from './courses/courses-report.module.js';
import { MembershipsReportModule } from './memberships/memberships-report.module.js';
import { CertificatesReportModule } from './certificates/certificates-report.module.js';
import { LmsReportModule } from './lms/lms-report.module.js';
import { EventsReportModule } from './events/events-report.module.js';
import { StaffTrainersReportModule } from './staff-trainers/staff-trainers-report.module.js';
import { BusinessPerformanceModule } from './business-performance/business-performance.module.js';
import { ExportsModule } from './exports/exports.module.js';

/**
 * Reports & KPI Dashboard module.
 *
 * This module is read-only: it aggregates data from existing academy modules
 * (students, enrollments, payments, courses, memberships, certificates, LMS,
 * events, staff/trainers) using PostgreSQL views and raw SQL queries. It does
 * not own or modify any business data.
 *
 * No TypeORM entities are registered here for existing business tables. The
 * reporting services inject the shared `DataSource` and execute read-only SQL
 * against the `vw_report_*` views created in the reporting migrations.
 */
@Module({
  imports: [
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
    ExportsModule,
  ],
  exports: [],
})
export class ReportsModule {}
