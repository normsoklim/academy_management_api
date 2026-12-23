import {
  Body,
  Controller,
  Post,
  Req,
  UseGuards,
  StreamableFile,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';

import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../../permissions/guards/permissions.guard.js';
import { RequirePermissions } from '../../permissions/decorators/require-permissions.decorator.js';
import { AuditLogsService } from '../../audit-logs/audit-logs.service.js';
import { getRequestInfo } from '../../../common/request-info.js';

import { ReportExportService } from './services/report-export.service.js';
import { CreateReportExportDto } from './dto/create-report-export.dto.js';
import { REPORTS_PERMISSIONS } from '../authorization/reports-permissions.constants.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
  };
}

const EXPORT_PERMISSION_MAP: Record<string, string> = {
  [REPORTS_PERMISSIONS.studentsView]: REPORTS_PERMISSIONS.studentsExport,
  [REPORTS_PERMISSIONS.revenueView]: REPORTS_PERMISSIONS.revenueExport,
  [REPORTS_PERMISSIONS.staffTrainersView]: REPORTS_PERMISSIONS.staffTrainersExport,
};

@ApiTags('Reports - Exports')
@ApiBearerAuth()
@Controller('reports/exports')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class ExportsController {
  constructor(
    private readonly reportExportService: ReportExportService,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  @Post()
  @RequirePermissions(REPORTS_PERMISSIONS.exportsCreate)
  @ApiOperation({ summary: 'Export report (CSV, XLSX, or PDF)' })
  async exportReport(
    @Body() dto: CreateReportExportDto,
    @Req() request: AuthenticatedRequest,
  ): Promise<StreamableFile> {
    const result = await this.reportExportService.export(
      dto.reportKey,
      dto.format,
      dto.filters ?? {},
      request.user.id,
      request as Request,
    );

    await this.auditLogsService.record({
      actorUserId: request.user.id,
      action: 'REPORT_EXPORT',
      entityType: 'REPORT_EXPORT',
      entityId: result.filename,
      description: `Exported ${dto.reportKey} report as ${dto.format}.`,
      metadata: {
        reportKey: dto.reportKey,
        format: dto.format,
        filters: dto.filters ?? {},
        recordCount: 0,
        ...getRequestInfo(request),
      },
    });

    return new StreamableFile(result.buffer, {
      type: result.contentType,
      disposition: `attachment; filename="${result.filename}"`,
    });
  }

  /**
   * Returns the report-specific export permission key for a given report key,
   * or undefined if no report-specific export permission is required.
   */
  getExportPermission(reportKey: string): string | undefined {
    return EXPORT_PERMISSION_MAP[reportKey];
  }
}
