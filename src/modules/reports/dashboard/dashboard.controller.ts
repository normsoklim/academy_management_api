import {
  Controller,
  Get,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';

import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../../permissions/guards/permissions.guard.js';
import { RequirePermissions } from '../../permissions/decorators/require-permissions.decorator.js';
import { AuditLogsService } from '../../audit-logs/audit-logs.service.js';
import { getRequestInfo } from '../../../common/request-info.js';

import { DashboardService } from './dashboard.service.js';
import { ReportDateFilterDto } from '../common/dto/report-date-filter.dto.js';
import { REPORTS_PERMISSIONS } from '../authorization/reports-permissions.constants.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
  };
}

@ApiTags('Reports - Dashboard')
@ApiBearerAuth()
@Controller('reports/dashboard')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class DashboardController {
  constructor(
    private readonly dashboardService: DashboardService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  @Get('overview')
  @RequirePermissions(REPORTS_PERMISSIONS.dashboardView)
  @ApiOperation({ summary: 'Get management dashboard KPI overview' })
  async getOverview(
    @Query() filters: ReportDateFilterDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const result = await this.dashboardService.getOverview(filters);

    await this.auditLogsService.record({
      actorUserId: request.user.id,
      action: 'REPORT_DASHBOARD_ACCESS',
      entityType: 'REPORT',
      entityId: 'dashboard',
      description: 'Accessed management dashboard KPI overview.',
      metadata: {
        reportType: 'dashboard',
        filters,
        ...getRequestInfo(request),
      },
    });

    return result;
  }

  @Get('students')
  @RequirePermissions(REPORTS_PERMISSIONS.studentsView)
  @ApiOperation({ summary: 'Get student dashboard KPIs' })
  async getStudentKpis(
    @Query() filters: ReportDateFilterDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const result = await this.dashboardService.getStudentKpis(filters);

    await this.auditLogsService.record({
      actorUserId: request.user.id,
      action: 'REPORT_STUDENTS_ACCESS',
      entityType: 'REPORT',
      entityId: 'students',
      description: 'Accessed student dashboard KPIs.',
      metadata: {
        reportType: 'students',
        filters,
        ...getRequestInfo(request),
      },
    });

    return result;
  }

  @Get('enrollments')
  @RequirePermissions(REPORTS_PERMISSIONS.enrollmentsView)
  @ApiOperation({ summary: 'Get enrollment dashboard KPIs' })
  async getEnrollmentKpis(
    @Query() filters: ReportDateFilterDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const result = await this.dashboardService.getEnrollmentKpis(filters);

    await this.auditLogsService.record({
      actorUserId: request.user.id,
      action: 'REPORT_ENROLLMENTS_ACCESS',
      entityType: 'REPORT',
      entityId: 'enrollments',
      description: 'Accessed enrollment dashboard KPIs.',
      metadata: {
        reportType: 'enrollments',
        filters,
        ...getRequestInfo(request),
      },
    });

    return result;
  }

  @Get('revenue')
  @RequirePermissions(REPORTS_PERMISSIONS.revenueView)
  @ApiOperation({ summary: 'Get revenue dashboard KPIs' })
  async getRevenueKpis(
    @Query() filters: ReportDateFilterDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const result = await this.dashboardService.getRevenueKpis(filters);

    await this.auditLogsService.record({
      actorUserId: request.user.id,
      action: 'REPORT_REVENUE_ACCESS',
      entityType: 'REPORT',
      entityId: 'revenue',
      description: 'Accessed revenue dashboard KPIs.',
      metadata: {
        reportType: 'revenue',
        filters,
        ...getRequestInfo(request),
      },
    });

    return result;
  }

  @Get('courses')
  @RequirePermissions(REPORTS_PERMISSIONS.coursesView)
  @ApiOperation({ summary: 'Get course dashboard KPIs' })
  async getCourseKpis(
    @Query() filters: ReportDateFilterDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const result = await this.dashboardService.getCourseKpis(filters);

    await this.auditLogsService.record({
      actorUserId: request.user.id,
      action: 'REPORT_COURSES_ACCESS',
      entityType: 'REPORT',
      entityId: 'courses',
      description: 'Accessed course dashboard KPIs.',
      metadata: {
        reportType: 'courses',
        filters,
        ...getRequestInfo(request),
      },
    });

    return result;
  }

  @Get('memberships')
  @RequirePermissions(REPORTS_PERMISSIONS.membershipsView)
  @ApiOperation({ summary: 'Get membership dashboard KPIs' })
  async getMembershipKpis(
    @Query() filters: ReportDateFilterDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const result = await this.dashboardService.getMembershipKpis(filters);

    await this.auditLogsService.record({
      actorUserId: request.user.id,
      action: 'REPORT_MEMBERSHIPS_ACCESS',
      entityType: 'REPORT',
      entityId: 'memberships',
      description: 'Accessed membership dashboard KPIs.',
      metadata: {
        reportType: 'memberships',
        filters,
        ...getRequestInfo(request),
      },
    });

    return result;
  }

  @Get('certificates')
  @RequirePermissions(REPORTS_PERMISSIONS.certificatesView)
  @ApiOperation({ summary: 'Get certificate dashboard KPIs' })
  async getCertificateKpis(
    @Query() filters: ReportDateFilterDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const result = await this.dashboardService.getCertificateKpis(filters);

    await this.auditLogsService.record({
      actorUserId: request.user.id,
      action: 'REPORT_CERTIFICATES_ACCESS',
      entityType: 'REPORT',
      entityId: 'certificates',
      description: 'Accessed certificate dashboard KPIs.',
      metadata: {
        reportType: 'certificates',
        filters,
        ...getRequestInfo(request),
      },
    });

    return result;
  }

  @Get('lms')
  @RequirePermissions(REPORTS_PERMISSIONS.lmsView)
  @ApiOperation({ summary: 'Get LMS dashboard KPIs' })
  async getLmsKpis(
    @Query() filters: ReportDateFilterDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const result = await this.dashboardService.getLmsKpis(filters);

    await this.auditLogsService.record({
      actorUserId: request.user.id,
      action: 'REPORT_LMS_ACCESS',
      entityType: 'REPORT',
      entityId: 'lms',
      description: 'Accessed LMS dashboard KPIs.',
      metadata: {
        reportType: 'lms',
        filters,
        ...getRequestInfo(request),
      },
    });

    return result;
  }

  @Get('events')
  @RequirePermissions(REPORTS_PERMISSIONS.eventsView)
  @ApiOperation({ summary: 'Get events dashboard KPIs' })
  async getEventKpis(
    @Query() filters: ReportDateFilterDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const result = await this.dashboardService.getEventKpis(filters);

    await this.auditLogsService.record({
      actorUserId: request.user.id,
      action: 'REPORT_EVENTS_ACCESS',
      entityType: 'REPORT',
      entityId: 'events',
      description: 'Accessed events dashboard KPIs.',
      metadata: {
        reportType: 'events',
        filters,
        ...getRequestInfo(request),
      },
    });

    return result;
  }

  @Get('staff-trainers')
  @RequirePermissions(REPORTS_PERMISSIONS.staffTrainersView)
  @ApiOperation({ summary: 'Get staff and trainer dashboard KPIs' })
  async getStaffTrainerKpis(
    @Query() filters: ReportDateFilterDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const result = await this.dashboardService.getStaffTrainerKpis(filters);

    await this.auditLogsService.record({
      actorUserId: request.user.id,
      action: 'REPORT_STAFF_TRAINERS_ACCESS',
      entityType: 'REPORT',
      entityId: 'staff-trainers',
      description: 'Accessed staff and trainer dashboard KPIs.',
      metadata: {
        reportType: 'staff-trainers',
        filters,
        ...getRequestInfo(request),
      },
    });

    return result;
  }
}
