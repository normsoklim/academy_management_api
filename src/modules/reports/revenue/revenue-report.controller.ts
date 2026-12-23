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

import { RevenueReportService } from './revenue-report.service.js';
import { RevenueReportFilterDto } from './dto/revenue-report-filter.dto.js';
import { REPORTS_PERMISSIONS } from '../authorization/reports-permissions.constants.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
  };
}

@ApiTags('Reports - Revenue')
@ApiBearerAuth()
@Controller('reports/revenue')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class RevenueReportController {
  constructor(
    private readonly revenueReportService: RevenueReportService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  @Get('overview')
  @RequirePermissions(REPORTS_PERMISSIONS.revenueView)
  @ApiOperation({ summary: 'Get financial KPI summary' })
  async getOverview(
    @Query() filters: RevenueReportFilterDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const result = await this.revenueReportService.getOverview(filters);

    await this.auditLogsService.record({
      actorUserId: request.user.id,
      action: 'REPORT_REVENUE_ACCESS',
      entityType: 'REPORT',
      entityId: 'revenue',
      description: 'Accessed revenue analytics overview.',
      metadata: {
        reportType: 'revenue',
        filters,
        ...getRequestInfo(request),
      },
    });

    return result;
  }

  @Get('trends')
  @RequirePermissions(REPORTS_PERMISSIONS.revenueView)
  @ApiOperation({ summary: 'Get revenue trends' })
  getTrends(@Query() filter: RevenueReportFilterDto) {
    return this.revenueReportService.getTrends(filter);
  }

  @Get('payment-status')
  @RequirePermissions(REPORTS_PERMISSIONS.revenueView)
  @ApiOperation({ summary: 'Get payment status distribution' })
  getPaymentStatus(@Query() filter: RevenueReportFilterDto) {
    return this.revenueReportService.getPaymentStatus(filter);
  }

  @Get('payment-methods')
  @RequirePermissions(REPORTS_PERMISSIONS.revenueView)
  @ApiOperation({ summary: 'Get revenue by payment method' })
  getPaymentMethods(@Query() filter: RevenueReportFilterDto) {
    return this.revenueReportService.getPaymentMethods(filter);
  }

  @Get('outstanding')
  @RequirePermissions(REPORTS_PERMISSIONS.revenueView)
  @ApiOperation({ summary: 'Get outstanding balances' })
  getOutstanding(@Query() filter: RevenueReportFilterDto) {
    return this.revenueReportService.getOutstanding(filter);
  }

  @Get('by-course')
  @RequirePermissions(REPORTS_PERMISSIONS.revenueView)
  @ApiOperation({ summary: 'Get revenue by course' })
  getByCourse(@Query() filter: RevenueReportFilterDto) {
    return this.revenueReportService.getByCourse(filter);
  }

  @Get('by-membership')
  @RequirePermissions(REPORTS_PERMISSIONS.revenueView)
  @ApiOperation({ summary: 'Get revenue by membership type' })
  getByMembership(@Query() filter: RevenueReportFilterDto) {
    return this.revenueReportService.getByMembership(filter);
  }

  @Get('refunds')
  @RequirePermissions(REPORTS_PERMISSIONS.revenueView)
  @ApiOperation({ summary: 'Get refund analytics' })
  getRefunds(@Query() filter: RevenueReportFilterDto) {
    return this.revenueReportService.getRefunds(filter);
  }

  @Get('growth')
  @RequirePermissions(REPORTS_PERMISSIONS.revenueView)
  @ApiOperation({ summary: 'Compare revenue growth between periods' })
  getGrowth(@Query() filter: RevenueReportFilterDto) {
    return this.revenueReportService.getGrowth(filter);
  }
}
