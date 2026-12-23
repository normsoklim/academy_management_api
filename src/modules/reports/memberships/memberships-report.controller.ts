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

import { MembershipsReportService } from './memberships-report.service.js';
import { MembershipReportFilterDto } from './dto/membership-report-filter.dto.js';
import { REPORTS_PERMISSIONS } from '../authorization/reports-permissions.constants.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
  };
}

@ApiTags('Reports - Memberships')
@ApiBearerAuth()
@Controller('reports/memberships')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class MembershipsReportController {
  constructor(
    private readonly membershipsReportService: MembershipsReportService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  @Get('overview')
  @RequirePermissions(REPORTS_PERMISSIONS.membershipsView)
  @ApiOperation({ summary: 'Get membership analytics summary' })
  async getOverview(
    @Query() filters: MembershipReportFilterDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const result = await this.membershipsReportService.getOverview(filters);

    await this.auditLogsService.record({
      actorUserId: request.user.id,
      action: 'REPORT_MEMBERSHIPS_ACCESS',
      entityType: 'REPORT',
      entityId: 'memberships',
      description: 'Accessed membership analytics overview.',
      metadata: {
        reportType: 'memberships',
        filters,
        ...getRequestInfo(request),
      },
    });

    return result;
  }

  @Get('type-distribution')
  @RequirePermissions(REPORTS_PERMISSIONS.membershipsView)
  @ApiOperation({ summary: 'Get membership counts by type' })
  getTypeDistribution(@Query() filter: MembershipReportFilterDto) {
    return this.membershipsReportService.getTypeDistribution(filter);
  }

  @Get('trends')
  @RequirePermissions(REPORTS_PERMISSIONS.membershipsView)
  @ApiOperation({ summary: 'Get new membership trends' })
  getTrends(@Query() filter: MembershipReportFilterDto) {
    return this.membershipsReportService.getTrends(filter);
  }

  @Get('status-distribution')
  @RequirePermissions(REPORTS_PERMISSIONS.membershipsView)
  @ApiOperation({ summary: 'Get membership status breakdown' })
  getStatusDistribution(@Query() filter: MembershipReportFilterDto) {
    return this.membershipsReportService.getStatusDistribution(filter);
  }

  @Get('growth')
  @RequirePermissions(REPORTS_PERMISSIONS.membershipsView)
  @ApiOperation({ summary: 'Compare membership growth between periods' })
  getGrowth(@Query() filter: MembershipReportFilterDto) {
    return this.membershipsReportService.getGrowth(filter);
  }

  @Get('renewals')
  @RequirePermissions(REPORTS_PERMISSIONS.membershipsView)
  @ApiOperation({ summary: 'Get renewal statistics' })
  getRenewals(@Query() filter: MembershipReportFilterDto) {
    return this.membershipsReportService.getRenewals(filter);
  }

  @Get('expirations')
  @RequirePermissions(REPORTS_PERMISSIONS.membershipsView)
  @ApiOperation({ summary: 'Get expiration statistics and trends' })
  getExpirations(@Query() filter: MembershipReportFilterDto) {
    return this.membershipsReportService.getExpirations(filter);
  }

  @Get('upcoming-expirations')
  @RequirePermissions(REPORTS_PERMISSIONS.membershipsView)
  @ApiOperation({ summary: 'Get memberships expiring soon' })
  getUpcomingExpirations(@Query() filter: MembershipReportFilterDto) {
    return this.membershipsReportService.getUpcomingExpirations(filter);
  }

  @Get('revenue')
  @RequirePermissions(REPORTS_PERMISSIONS.membershipsView)
  @ApiOperation({ summary: 'Get membership revenue analytics' })
  getRevenue(@Query() filter: MembershipReportFilterDto) {
    return this.membershipsReportService.getRevenue(filter);
  }
}
