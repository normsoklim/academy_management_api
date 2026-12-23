import {
  Body,
  Controller,
  Get,
  Post,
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

import { CoursesReportService } from './courses-report.service.js';
import { CourseReportFilterDto } from './dto/course-report-filter.dto.js';
import { CourseComparisonDto } from './dto/course-comparison.dto.js';
import { REPORTS_PERMISSIONS } from '../authorization/reports-permissions.constants.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
  };
}

@ApiTags('Reports - Courses')
@ApiBearerAuth()
@Controller('reports/courses')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class CoursesReportController {
  constructor(
    private readonly coursesReportService: CoursesReportService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  @Get('overview')
  @RequirePermissions(REPORTS_PERMISSIONS.coursesView)
  @ApiOperation({ summary: 'Get overall course statistics' })
  async getOverview(
    @Query() filters: CourseReportFilterDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const result = await this.coursesReportService.getOverview();

    await this.auditLogsService.record({
      actorUserId: request.user.id,
      action: 'REPORT_COURSES_ACCESS',
      entityType: 'REPORT',
      entityId: 'courses',
      description: 'Accessed course analytics overview.',
      metadata: {
        reportType: 'courses',
        filters,
        ...getRequestInfo(request),
      },
    });

    return result;
  }

  @Get('popularity')
  @RequirePermissions(REPORTS_PERMISSIONS.coursesView)
  @ApiOperation({ summary: 'Get most and least popular courses' })
  getPopularity(@Query() filters: CourseReportFilterDto) {
    return this.coursesReportService.getPopularity(filters);
  }

  @Get('enrollment-trends')
  @RequirePermissions(REPORTS_PERMISSIONS.coursesView)
  @ApiOperation({ summary: 'Get enrollment trends by course' })
  getEnrollmentTrends(@Query() filters: CourseReportFilterDto) {
    return this.coursesReportService.getEnrollmentTrends(filters);
  }

  @Get('performance')
  @RequirePermissions(REPORTS_PERMISSIONS.coursesView)
  @ApiOperation({ summary: 'Get course performance statistics' })
  getPerformance(@Query() filters: CourseReportFilterDto) {
    return this.coursesReportService.getPerformance(filters);
  }

  @Get('completion-rates')
  @RequirePermissions(REPORTS_PERMISSIONS.coursesView)
  @ApiOperation({ summary: 'Get completion rates by course' })
  getCompletionRates(@Query() filters: CourseReportFilterDto) {
    return this.coursesReportService.getCompletionRates(filters);
  }

  @Get('batch-performance')
  @RequirePermissions(REPORTS_PERMISSIONS.coursesView)
  @ApiOperation({ summary: 'Get batch performance comparison' })
  getBatchPerformance(@Query() filters: CourseReportFilterDto) {
    return this.coursesReportService.getBatchPerformance(filters);
  }

  @Get('revenue')
  @RequirePermissions(REPORTS_PERMISSIONS.coursesView)
  @ApiOperation({ summary: 'Get revenue by course' })
  getRevenue(@Query() filters: CourseReportFilterDto) {
    return this.coursesReportService.getRevenue(filters);
  }

  @Post('comparison')
  @RequirePermissions(REPORTS_PERMISSIONS.coursesView)
  @ApiOperation({ summary: 'Compare selected courses' })
  getComparison(@Query() filters: CourseReportFilterDto, @Body() body: CourseComparisonDto) {
    return this.coursesReportService.getComparison(body.courseIds);
  }

  @Get('growth')
  @RequirePermissions(REPORTS_PERMISSIONS.coursesView)
  @ApiOperation({ summary: 'Get course enrollment growth' })
  getGrowth(@Query() filters: CourseReportFilterDto) {
    return this.coursesReportService.getGrowth(filters);
  }
}
