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

import { LmsReportService } from './lms-report.service.js';
import { LmsReportFilterDto } from './dto/lms-report-filter.dto.js';
import { REPORTS_PERMISSIONS } from '../authorization/reports-permissions.constants.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
  };
}

@ApiTags('Reports - LMS')
@ApiBearerAuth()
@Controller('reports/lms')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class LmsReportController {
  constructor(
    private readonly lmsReportService: LmsReportService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  @Get('overview')
  @RequirePermissions(REPORTS_PERMISSIONS.lmsView)
  @ApiOperation({ summary: 'Get LMS analytics summary' })
  async getOverview(
    @Query() filters: LmsReportFilterDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const result = await this.lmsReportService.getOverview(filters);

    await this.auditLogsService.record({
      actorUserId: request.user.id,
      action: 'REPORT_LMS_ACCESS',
      entityType: 'REPORT',
      entityId: 'lms',
      description: 'Accessed LMS analytics overview.',
      metadata: {
        reportType: 'lms',
        filters,
        ...getRequestInfo(request),
      },
    });

    return result;
  }

  @Get('activity-trends')
  @RequirePermissions(REPORTS_PERMISSIONS.lmsView)
  @ApiOperation({ summary: 'Get learning activity trends' })
  getActivityTrends(@Query() filters: LmsReportFilterDto) {
    return this.lmsReportService.getActivityTrends(filters);
  }

  @Get('lesson-completion')
  @RequirePermissions(REPORTS_PERMISSIONS.lmsView)
  @ApiOperation({ summary: 'Get lesson completion statistics' })
  getLessonCompletion(@Query() filters: LmsReportFilterDto) {
    return this.lmsReportService.getLessonCompletion(filters);
  }

  @Get('progress')
  @RequirePermissions(REPORTS_PERMISSIONS.lmsView)
  @ApiOperation({ summary: 'Get overall learning progress' })
  getProgress(@Query() filters: LmsReportFilterDto) {
    return this.lmsReportService.getProgress(filters);
  }

  @Get('module-performance')
  @RequirePermissions(REPORTS_PERMISSIONS.lmsView)
  @ApiOperation({ summary: 'Get progress by learning module' })
  getModulePerformance(@Query() filters: LmsReportFilterDto) {
    return this.lmsReportService.getModulePerformance(filters);
  }

  @Get('course-performance')
  @RequirePermissions(REPORTS_PERMISSIONS.lmsView)
  @ApiOperation({ summary: 'Get progress by course' })
  getCoursePerformance(@Query() filters: LmsReportFilterDto) {
    return this.lmsReportService.getCoursePerformance(filters);
  }

  @Get('batch-performance')
  @RequirePermissions(REPORTS_PERMISSIONS.lmsView)
  @ApiOperation({ summary: 'Get progress by batch' })
  getBatchPerformance(@Query() filters: LmsReportFilterDto) {
    return this.lmsReportService.getBatchPerformance(filters);
  }

  @Get('student-progress')
  @RequirePermissions(REPORTS_PERMISSIONS.lmsView)
  @ApiOperation({ summary: 'Get individual student learning progress' })
  getStudentProgress(@Query() filters: LmsReportFilterDto) {
    return this.lmsReportService.getStudentProgress(filters);
  }

  @Get('video-engagement')
  @RequirePermissions(REPORTS_PERMISSIONS.lmsView)
  @ApiOperation({ summary: 'Get video viewing statistics' })
  getVideoEngagement(@Query() filters: LmsReportFilterDto) {
    return this.lmsReportService.getVideoEngagement(filters);
  }

  @Get('engagement')
  @RequirePermissions(REPORTS_PERMISSIONS.lmsView)
  @ApiOperation({ summary: 'Get learner engagement statistics' })
  getEngagement(@Query() filters: LmsReportFilterDto) {
    return this.lmsReportService.getEngagement(filters);
  }
}
