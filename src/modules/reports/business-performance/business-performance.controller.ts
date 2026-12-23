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

import { BusinessPerformanceService } from './business-performance.service.js';
import { BusinessPerformanceFilterDto } from './dto/business-performance-filter.dto.js';
import { REPORTS_PERMISSIONS } from '../authorization/reports-permissions.constants.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
  };
}

@ApiTags('Reports - Business Performance')
@ApiBearerAuth()
@Controller('reports/business-performance')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class BusinessPerformanceController {
  constructor(
    private readonly businessPerformanceService: BusinessPerformanceService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  @Get('overview')
  @RequirePermissions(REPORTS_PERMISSIONS.businessPerformanceView)
  @ApiOperation({ summary: 'Get overall business KPI summary' })
  async getOverview(
    @Query() filters: BusinessPerformanceFilterDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const result = await this.businessPerformanceService.getOverview(filters);

    await this.auditLogsService.record({
      actorUserId: request.user.id,
      action: 'REPORT_BUSINESS_ACCESS',
      entityType: 'REPORT',
      entityId: 'business-performance',
      description: 'Accessed business performance overview.',
      metadata: {
        reportType: 'business-performance',
        filters,
        ...getRequestInfo(request),
      },
    });

    return result;
  }

  @Get('trends')
  @RequirePermissions(REPORTS_PERMISSIONS.businessPerformanceView)
  @ApiOperation({ summary: 'Get business performance trends' })
  getTrends(@Query() filter: BusinessPerformanceFilterDto) {
    return this.businessPerformanceService.getTrends(filter);
  }

  @Get('revenue-performance')
  @RequirePermissions(REPORTS_PERMISSIONS.businessPerformanceView)
  @ApiOperation({ summary: 'Get revenue and financial summary' })
  getRevenuePerformance(@Query() filter: BusinessPerformanceFilterDto) {
    return this.businessPerformanceService.getRevenuePerformance(filter);
  }

  @Get('student-performance')
  @RequirePermissions(REPORTS_PERMISSIONS.businessPerformanceView)
  @ApiOperation({ summary: 'Get student and enrollment summary' })
  getStudentPerformance(@Query() filter: BusinessPerformanceFilterDto) {
    return this.businessPerformanceService.getStudentPerformance(filter);
  }

  @Get('enrollment-performance')
  @RequirePermissions(REPORTS_PERMISSIONS.businessPerformanceView)
  @ApiOperation({ summary: 'Get enrollment summary' })
  getEnrollmentPerformance(@Query() filter: BusinessPerformanceFilterDto) {
    return this.businessPerformanceService.getEnrollmentPerformance(filter);
  }

  @Get('course-performance')
  @RequirePermissions(REPORTS_PERMISSIONS.businessPerformanceView)
  @ApiOperation({ summary: 'Get course performance summary' })
  getCoursePerformance() {
    return this.businessPerformanceService.getCoursePerformance();
  }

  @Get('membership-performance')
  @RequirePermissions(REPORTS_PERMISSIONS.businessPerformanceView)
  @ApiOperation({ summary: 'Get membership summary' })
  getMembershipPerformance(@Query() filter: BusinessPerformanceFilterDto) {
    return this.businessPerformanceService.getMembershipPerformance(filter);
  }

  @Get('certificate-performance')
  @RequirePermissions(REPORTS_PERMISSIONS.businessPerformanceView)
  @ApiOperation({ summary: 'Get certificate summary' })
  getCertificatePerformance(@Query() filter: BusinessPerformanceFilterDto) {
    return this.businessPerformanceService.getCertificatePerformance(filter);
  }

  @Get('lms-performance')
  @RequirePermissions(REPORTS_PERMISSIONS.businessPerformanceView)
  @ApiOperation({ summary: 'Get LMS summary' })
  getLmsPerformance(@Query() filter: BusinessPerformanceFilterDto) {
    return this.businessPerformanceService.getLmsPerformance(filter);
  }

  @Get('event-performance')
  @RequirePermissions(REPORTS_PERMISSIONS.businessPerformanceView)
  @ApiOperation({ summary: 'Get event summary' })
  getEventPerformance(@Query() filter: BusinessPerformanceFilterDto) {
    return this.businessPerformanceService.getEventPerformance(filter);
  }

  @Get('workforce-performance')
  @RequirePermissions(REPORTS_PERMISSIONS.businessPerformanceView)
  @ApiOperation({ summary: 'Get staff and trainer summary' })
  getWorkforcePerformance(@Query() filter: BusinessPerformanceFilterDto) {
    return this.businessPerformanceService.getWorkforcePerformance(filter);
  }

  @Get('comparison')
  @RequirePermissions(REPORTS_PERMISSIONS.businessPerformanceView)
  @ApiOperation({ summary: 'Compare two reporting periods' })
  getComparison(@Query() filter: BusinessPerformanceFilterDto) {
    return this.businessPerformanceService.getComparison(filter);
  }
}
