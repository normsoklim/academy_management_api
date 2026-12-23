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

import { StudentsReportService } from './students-report.service.js';
import {
  StudentReportFilterDto,
  StudentGrowthFilterDto,
} from './dto/student-report-filter.dto.js';
import { REPORTS_PERMISSIONS } from '../authorization/reports-permissions.constants.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
  };
}

@ApiTags('Reports - Students')
@ApiBearerAuth()
@Controller('reports/students')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class StudentsReportController {
  constructor(
    private readonly studentsReportService: StudentsReportService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  @Get('overview')
  @RequirePermissions(REPORTS_PERMISSIONS.studentsView)
  @ApiOperation({ summary: 'Get student analytics summary' })
  async getOverview(
    @Query() filter: StudentReportFilterDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const result = await this.studentsReportService.getOverview(filter);

    await this.auditLogsService.record({
      actorUserId: request.user.id,
      action: 'REPORT_STUDENTS_ACCESS',
      entityType: 'REPORT',
      entityId: 'students',
      description: 'Accessed student analytics overview.',
      metadata: {
        reportType: 'students',
        filter,
        ...getRequestInfo(request),
      },
    });

    return result;
  }

  @Get('registration-trends')
  @RequirePermissions(REPORTS_PERMISSIONS.studentsView)
  @ApiOperation({ summary: 'Get student registration trends over time' })
  getRegistrationTrends(@Query() filter: StudentReportFilterDto) {
    return this.studentsReportService.getRegistrationTrends(filter);
  }

  @Get('status-distribution')
  @RequirePermissions(REPORTS_PERMISSIONS.studentsView)
  @ApiOperation({ summary: 'Get student distribution by status' })
  getStatusDistribution(@Query() filter: StudentReportFilterDto) {
    return this.studentsReportService.getStatusDistribution(filter);
  }

  @Get('department-distribution')
  @RequirePermissions(REPORTS_PERMISSIONS.studentsView)
  @ApiOperation({ summary: 'Get students by department/organization' })
  getDepartmentDistribution(@Query() filter: StudentReportFilterDto) {
    return this.studentsReportService.getDepartmentDistribution(filter);
  }

  @Get('gender-distribution')
  @RequirePermissions(REPORTS_PERMISSIONS.studentsView)
  @ApiOperation({ summary: 'Get students by gender' })
  getGenderDistribution(@Query() filter: StudentReportFilterDto) {
    return this.studentsReportService.getGenderDistribution(filter);
  }

  @Get('academic-year-distribution')
  @RequirePermissions(REPORTS_PERMISSIONS.studentsView)
  @ApiOperation({ summary: 'Get students by academic year (registration year)' })
  getAcademicYearDistribution(@Query() filter: StudentReportFilterDto) {
    return this.studentsReportService.getAcademicYearDistribution(filter);
  }

  @Get('growth')
  @RequirePermissions(REPORTS_PERMISSIONS.studentsView)
  @ApiOperation({ summary: 'Compare student growth between two periods' })
  getGrowth(@Query() filter: StudentGrowthFilterDto) {
    return this.studentsReportService.getGrowth(filter);
  }
}
