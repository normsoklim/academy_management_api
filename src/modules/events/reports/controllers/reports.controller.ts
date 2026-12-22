import {
  Controller,
  Get,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';

import { ReportsService } from '../services/reports.service.js';
import { EventReportFilterDto } from '../dto/event-report-filter.dto.js';
import { EventRegistrationReportFilterDto } from '../dto/event-registration-report-filter.dto.js';

import { JwtAuthGuard } from '../../../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../../../permissions/guards/permissions.guard.js';
import { RequirePermissions } from '../../../permissions/decorators/require-permissions.decorator.js';
import { ResponseMessage } from '../../../../common/decorators/response-message.decorator.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
    roles?: string[];
  };
}

@ApiTags('Event Reports')
@ApiBearerAuth()
@Controller('events/reports')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('overview')
  @RequirePermissions('events.reports.read')
  @ResponseMessage('Event overview retrieved successfully.')
  @ApiOperation({ summary: 'Get overall event statistics dashboard' })
  @ApiResponse({ status: 200, description: 'Event overview report' })
  overview(@Query() filter: EventReportFilterDto) {
    return this.reportsService.overview(filter);
  }

  @Get('by-status')
  @RequirePermissions('events.reports.read')
  @ResponseMessage('Events by status retrieved successfully.')
  @ApiOperation({ summary: 'Get events grouped by status' })
  @ApiResponse({ status: 200, description: 'Events by status report' })
  byStatus(@Query() filter: EventReportFilterDto) {
    return this.reportsService.byStatus(filter);
  }

  @Get('by-category')
  @RequirePermissions('events.reports.read')
  @ResponseMessage('Events by category retrieved successfully.')
  @ApiOperation({ summary: 'Get events grouped by category' })
  @ApiResponse({ status: 200, description: 'Events by category report' })
  byCategory(@Query() filter: EventReportFilterDto) {
    return this.reportsService.byCategory(filter);
  }

  @Get('by-month')
  @RequirePermissions('events.reports.read')
  @ResponseMessage('Monthly event statistics retrieved successfully.')
  @ApiOperation({ summary: 'Get monthly event statistics' })
  @ApiResponse({ status: 200, description: 'Monthly event report' })
  byMonth(@Query() filter: EventReportFilterDto) {
    return this.reportsService.byMonth(filter);
  }

  @Get('registrations')
  @RequirePermissions('events.reports.read')
  @ResponseMessage('Registration statistics retrieved successfully.')
  @ApiOperation({ summary: 'Get registration statistics by status' })
  @ApiResponse({ status: 200, description: 'Registration statistics report' })
  registrations(@Query() filter: EventRegistrationReportFilterDto) {
    return this.reportsService.registrations(filter);
  }

  @Get('participants')
  @RequirePermissions('events.reports.read')
  @ResponseMessage('Participant type statistics retrieved successfully.')
  @ApiOperation({ summary: 'Get participant type statistics' })
  @ApiResponse({ status: 200, description: 'Participant type report' })
  participants(@Query() filter: EventRegistrationReportFilterDto) {
    return this.reportsService.participants(filter);
  }

  @Get('popular-events')
  @RequirePermissions('events.reports.read')
  @ResponseMessage('Popular events retrieved successfully.')
  @ApiOperation({ summary: 'Get most registered events' })
  @ApiResponse({ status: 200, description: 'Popular events report' })
  popularEvents(@Query() filter: EventReportFilterDto) {
    return this.reportsService.popularEvents(filter);
  }

  @Get('capacity')
  @RequirePermissions('events.reports.read')
  @ResponseMessage('Capacity utilization report retrieved successfully.')
  @ApiOperation({ summary: 'Get event capacity utilization' })
  @ApiResponse({ status: 200, description: 'Capacity report' })
  capacity(@Query() filter: EventReportFilterDto) {
    return this.reportsService.capacity(filter);
  }

  @Get('export')
  @RequirePermissions('events.reports.export')
  @ResponseMessage('Event report exported successfully.')
  @ApiOperation({ summary: 'Export event report data' })
  @ApiResponse({ status: 200, description: 'Exported report data' })
  export(@Query() filter: EventReportFilterDto) {
    return this.reportsService.export(filter);
  }
}
