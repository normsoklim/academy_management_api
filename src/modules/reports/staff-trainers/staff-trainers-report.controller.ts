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

import { StaffTrainersReportService } from './staff-trainers-report.service.js';
import { StaffTrainerReportFilterDto } from './dto/staff-trainer-report-filter.dto.js';
import { REPORTS_PERMISSIONS } from '../authorization/reports-permissions.constants.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
  };
}

@ApiTags('Reports - Staff & Trainers')
@ApiBearerAuth()
@Controller('reports/staff-trainers')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class StaffTrainersReportController {
  constructor(
    private readonly staffTrainersReportService: StaffTrainersReportService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  @Get('overview')
  @RequirePermissions(REPORTS_PERMISSIONS.staffTrainersView)
  @ApiOperation({ summary: 'Get workforce KPI summary' })
  async getOverview(
    @Query() filters: StaffTrainerReportFilterDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const result = await this.staffTrainersReportService.getOverview(filters);

    await this.auditLogsService.record({
      actorUserId: request.user.id,
      action: 'REPORT_STAFF_TRAINERS_ACCESS',
      entityType: 'REPORT',
      entityId: 'staff-trainers',
      description: 'Accessed staff and trainer analytics overview.',
      metadata: {
        reportType: 'staff-trainers',
        filters,
        ...getRequestInfo(request),
      },
    });

    return result;
  }

  @Get('staff-overview')
  @RequirePermissions(REPORTS_PERMISSIONS.staffTrainersView)
  @ApiOperation({ summary: 'Get staff KPI summary' })
  getStaffOverview(@Query() filters: StaffTrainerReportFilterDto) {
    return this.staffTrainersReportService.getStaffOverview(filters);
  }

  @Get('trainer-overview')
  @RequirePermissions(REPORTS_PERMISSIONS.staffTrainersView)
  @ApiOperation({ summary: 'Get trainer KPI summary' })
  getTrainerOverview(@Query() filters: StaffTrainerReportFilterDto) {
    return this.staffTrainersReportService.getTrainerOverview(filters);
  }

  @Get('department-distribution')
  @RequirePermissions(REPORTS_PERMISSIONS.staffTrainersView)
  @ApiOperation({ summary: 'Get workforce by department' })
  getDepartmentDistribution(@Query() filters: StaffTrainerReportFilterDto) {
    return this.staffTrainersReportService.getDepartmentDistribution(filters);
  }

  @Get('employment-status')
  @RequirePermissions(REPORTS_PERMISSIONS.staffTrainersView)
  @ApiOperation({ summary: 'Get employment status breakdown' })
  getEmploymentStatus(@Query() filters: StaffTrainerReportFilterDto) {
    return this.staffTrainersReportService.getEmploymentStatus(filters);
  }

  @Get('trainer-workload')
  @RequirePermissions(REPORTS_PERMISSIONS.staffTrainersView)
  @ApiOperation({ summary: 'Get trainer course and batch workload' })
  getTrainerWorkload(@Query() filters: StaffTrainerReportFilterDto) {
    return this.staffTrainersReportService.getTrainerWorkload(filters);
  }

  @Get('trainer-activity')
  @RequirePermissions(REPORTS_PERMISSIONS.staffTrainersView)
  @ApiOperation({ summary: 'Get trainer teaching activity' })
  getTrainerActivity(@Query() filters: StaffTrainerReportFilterDto) {
    return this.staffTrainersReportService.getTrainerActivity(filters);
  }

  @Get('staff-trends')
  @RequirePermissions(REPORTS_PERMISSIONS.staffTrainersView)
  @ApiOperation({ summary: 'Get staff growth trends' })
  getStaffTrends(@Query() filters: StaffTrainerReportFilterDto) {
    return this.staffTrainersReportService.getStaffTrends(filters);
  }

  @Get('trainer-trends')
  @RequirePermissions(REPORTS_PERMISSIONS.staffTrainersView)
  @ApiOperation({ summary: 'Get trainer growth trends' })
  getTrainerTrends(@Query() filters: StaffTrainerReportFilterDto) {
    return this.staffTrainersReportService.getTrainerTrends(filters);
  }

  @Get('growth')
  @RequirePermissions(REPORTS_PERMISSIONS.staffTrainersView)
  @ApiOperation({ summary: 'Compare workforce growth between periods' })
  getGrowth(@Query() filters: StaffTrainerReportFilterDto) {
    return this.staffTrainersReportService.getGrowth(filters);
  }
}
