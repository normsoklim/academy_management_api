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

import { EventsReportService } from './events-report.service.js';
import { EventReportFilterDto } from './dto/event-report-filter.dto.js';
import { REPORTS_PERMISSIONS } from '../authorization/reports-permissions.constants.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
  };
}

@ApiTags('Reports - Events')
@ApiBearerAuth()
@Controller('reports/events')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class EventsReportController {
  constructor(
    private readonly eventsReportService: EventsReportService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  @Get('overview')
  @RequirePermissions(REPORTS_PERMISSIONS.eventsView)
  @ApiOperation({ summary: 'Get event KPI summary' })
  async getOverview(
    @Query() filters: EventReportFilterDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const result = await this.eventsReportService.getOverview(filters);

    await this.auditLogsService.record({
      actorUserId: request.user.id,
      action: 'REPORT_EVENTS_ACCESS',
      entityType: 'REPORT',
      entityId: 'events',
      description: 'Accessed events analytics overview.',
      metadata: {
        reportType: 'events',
        filters,
        ...getRequestInfo(request),
      },
    });

    return result;
  }

  @Get('trends')
  @RequirePermissions(REPORTS_PERMISSIONS.eventsView)
  @ApiOperation({ summary: 'Get event trends' })
  getTrends(@Query() filter: EventReportFilterDto) {
    return this.eventsReportService.getTrends(filter);
  }

  @Get('registration-overview')
  @RequirePermissions(REPORTS_PERMISSIONS.eventsView)
  @ApiOperation({ summary: 'Get registration KPI summary' })
  getRegistrationOverview(@Query() filter: EventReportFilterDto) {
    return this.eventsReportService.getRegistrationOverview(filter);
  }

  @Get('registration-trends')
  @RequirePermissions(REPORTS_PERMISSIONS.eventsView)
  @ApiOperation({ summary: 'Get registration trends' })
  getRegistrationTrends(@Query() filter: EventReportFilterDto) {
    return this.eventsReportService.getRegistrationTrends(filter);
  }

  @Get('category-distribution')
  @RequirePermissions(REPORTS_PERMISSIONS.eventsView)
  @ApiOperation({ summary: 'Get events by category' })
  getCategoryDistribution(@Query() filter: EventReportFilterDto) {
    return this.eventsReportService.getCategoryDistribution(filter);
  }

  @Get('type-distribution')
  @RequirePermissions(REPORTS_PERMISSIONS.eventsView)
  @ApiOperation({ summary: 'Get events by type' })
  getTypeDistribution(@Query() filter: EventReportFilterDto) {
    return this.eventsReportService.getTypeDistribution(filter);
  }

  @Get('popular')
  @RequirePermissions(REPORTS_PERMISSIONS.eventsView)
  @ApiOperation({ summary: 'Get most popular events' })
  getPopular(@Query() filter: EventReportFilterDto) {
    return this.eventsReportService.getPopular(filter);
  }

  @Get('capacity-utilization')
  @RequirePermissions(REPORTS_PERMISSIONS.eventsView)
  @ApiOperation({ summary: 'Get event capacity statistics' })
  getCapacityUtilization(@Query() filter: EventReportFilterDto) {
    return this.eventsReportService.getCapacityUtilization(filter);
  }

  @Get('participant-distribution')
  @RequirePermissions(REPORTS_PERMISSIONS.eventsView)
  @ApiOperation({ summary: 'Get participant type breakdown' })
  getParticipantDistribution(@Query() filter: EventReportFilterDto) {
    return this.eventsReportService.getParticipantDistribution(filter);
  }

  @Get('performance')
  @RequirePermissions(REPORTS_PERMISSIONS.eventsView)
  @ApiOperation({ summary: 'Get event performance statistics' })
  getPerformance(@Query() filter: EventReportFilterDto) {
    return this.eventsReportService.getPerformance(filter);
  }

  @Get('growth')
  @RequirePermissions(REPORTS_PERMISSIONS.eventsView)
  @ApiOperation({ summary: 'Compare event growth across periods' })
  getGrowth(@Query() filter: EventReportFilterDto) {
    return this.eventsReportService.getGrowth(filter);
  }
}
