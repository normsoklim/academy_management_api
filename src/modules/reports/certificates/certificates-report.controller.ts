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

import { CertificatesReportService } from './certificates-report.service.js';
import { CertificateReportFilterDto } from './dto/certificate-report-filter.dto.js';
import { REPORTS_PERMISSIONS } from '../authorization/reports-permissions.constants.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
  };
}

@ApiTags('Reports - Certificates')
@ApiBearerAuth()
@Controller('reports/certificates')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class CertificatesReportController {
  constructor(
    private readonly certificatesReportService: CertificatesReportService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  @Get('overview')
  @RequirePermissions(REPORTS_PERMISSIONS.certificatesView)
  @ApiOperation({ summary: 'Get certificate analytics summary' })
  async getOverview(
    @Query() filters: CertificateReportFilterDto,
    @Req() request: AuthenticatedRequest,
  ) {
    const result = await this.certificatesReportService.getOverview(filters);

    await this.auditLogsService.record({
      actorUserId: request.user.id,
      action: 'REPORT_CERTIFICATES_ACCESS',
      entityType: 'REPORT',
      entityId: 'certificates',
      description: 'Accessed certificate analytics overview.',
      metadata: {
        reportType: 'certificates',
        filters,
        ...getRequestInfo(request),
      },
    });

    return result;
  }

  @Get('trends')
  @RequirePermissions(REPORTS_PERMISSIONS.certificatesView)
  @ApiOperation({ summary: 'Get certificate issuance trends' })
  getTrends(@Query() filter: CertificateReportFilterDto) {
    return this.certificatesReportService.getTrends(filter);
  }

  @Get('status-distribution')
  @RequirePermissions(REPORTS_PERMISSIONS.certificatesView)
  @ApiOperation({ summary: 'Get certificate status breakdown' })
  getStatusDistribution(@Query() filter: CertificateReportFilterDto) {
    return this.certificatesReportService.getStatusDistribution(filter);
  }

  @Get('course-distribution')
  @RequirePermissions(REPORTS_PERMISSIONS.certificatesView)
  @ApiOperation({ summary: 'Get certificates by course' })
  getCourseDistribution(@Query() filter: CertificateReportFilterDto) {
    return this.certificatesReportService.getCourseDistribution(filter);
  }

  @Get('batch-distribution')
  @RequirePermissions(REPORTS_PERMISSIONS.certificatesView)
  @ApiOperation({ summary: 'Get certificates by batch' })
  getBatchDistribution(@Query() filter: CertificateReportFilterDto) {
    return this.certificatesReportService.getBatchDistribution(filter);
  }

  @Get('revocations')
  @RequirePermissions(REPORTS_PERMISSIONS.certificatesView)
  @ApiOperation({ summary: 'Get revocation statistics' })
  getRevocations(@Query() filter: CertificateReportFilterDto) {
    return this.certificatesReportService.getRevocations(filter);
  }

  @Get('student-distribution')
  @RequirePermissions(REPORTS_PERMISSIONS.certificatesView)
  @ApiOperation({ summary: 'Get student certificate statistics' })
  getStudentDistribution(@Query() filter: CertificateReportFilterDto) {
    return this.certificatesReportService.getStudentDistribution(filter);
  }

  @Get('growth')
  @RequirePermissions(REPORTS_PERMISSIONS.certificatesView)
  @ApiOperation({ summary: 'Compare certificate issuance between periods' })
  getGrowth(@Query() filter: CertificateReportFilterDto) {
    return this.certificatesReportService.getGrowth(filter);
  }
}
