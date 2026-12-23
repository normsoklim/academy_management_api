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

import { EnrollmentsReportService } from './enrollments-report.service.js';
import { EnrollmentReportFilterDto } from './dto/enrollment-report-filter.dto.js';
import { EnrollmentGrowthFilterDto } from './dto/enrollment-report-filter.dto.js';
import { REPORTS_PERMISSIONS } from '../authorization/reports-permissions.constants.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
  };
}

@ApiTags('Reports - Enrollments')
@ApiBearerAuth()
@Controller('reports/enrollments')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class EnrollmentsReportController {
  constructor(
    private readonly enrollmentsReportService: EnrollmentsReportService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  @Get('overview')
  @RequirePermissions(REPORTS_PERMISSIONS.enrollmentsView)
  @ApiOperation({ summary: 'Get enrollment analytics summary' })
  async getOverview(
    @Query() filters: EnrollmentReportFilterDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const result = await this.enrollmentsReportService.getOverview(filters);

    await this.auditLogsService.record({
      actorUserId: request.user.id,
      action: 'REPORT_ENROLLMENTS_ACCESS',
      entityType: 'REPORT',
      entityId: 'enrollments',
      description: 'Accessed enrollment analytics overview.',
      metadata: {
        reportType: 'enrollments',
        filters,
        ...getRequestInfo(request),
      },
    });

    return result;
  }

  @Get('trends')
  @RequirePermissions(REPORTS_PERMISSIONS.enrollmentsView)
  @ApiOperation({ summary: 'Get enrollment trends over time' })
  getTrends(@Query() filter: EnrollmentReportFilterDto) {
    return this.enrollmentsReportService.getTrends(filter);
  }

  @Get('status-distribution')
  @RequirePermissions(REPORTS_PERMISSIONS.enrollmentsView)
  @ApiOperation({ summary: 'Get enrollment status statistics' })
  getStatusDistribution(@Query() filter: EnrollmentReportFilterDto) {
    return this.enrollmentsReportService.getStatusDistribution(filter);
  }

  @Get('course-distribution')
  @RequirePermissions(REPORTS_PERMISSIONS.enrollmentsView)
  @ApiOperation({ summary: 'Get enrollment breakdown by course' })
  getCourseDistribution(@Query() filter: EnrollmentReportFilterDto) {
    return this.enrollmentsReportService.getCourseDistribution(filter);
  }

  @Get('batch-distribution')
  @RequirePermissions(REPORTS_PERMISSIONS.enrollmentsView)
  @ApiOperation({ summary: 'Get enrollment breakdown by batch' })
  getBatchDistribution(@Query() filter: EnrollmentReportFilterDto) {
    return this.enrollmentsReportService.getBatchDistribution(filter);
  }

  @Get('completion')
  @RequirePermissions(REPORTS_PERMISSIONS.enrollmentsView)
  @ApiOperation({ summary: 'Get enrollment completion statistics' })
  getCompletion(@Query() filter: EnrollmentReportFilterDto) {
    return this.enrollmentsReportService.getCompletion(filter);
  }

  @Get('cancellations')
  @RequirePermissions(REPORTS_PERMISSIONS.enrollmentsView)
  @ApiOperation({ summary: 'Get enrollment cancellation statistics' })
  getCancellations(@Query() filter: EnrollmentReportFilterDto) {
    return this.enrollmentsReportService.getCancellations(filter);
  }

  @Get('growth')
  @RequirePermissions(REPORTS_PERMISSIONS.enrollmentsView)
  @ApiOperation({ summary: 'Compare enrollment growth between periods' })
  getGrowth(@Query() filter: EnrollmentGrowthFilterDto) {
    return this.enrollmentsReportService.getGrowth(filter);
  }
}
