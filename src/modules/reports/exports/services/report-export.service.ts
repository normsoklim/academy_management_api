import {
  Injectable,
  BadRequestException,
} from '@nestjs/common';

import {
  ReportExportKey,
  ReportExportFormat,
} from '../dto/create-report-export.dto.js';
import { ReportExportResult } from '../interfaces/report-export.interface.js';
import { ExcelExportGenerator } from '../generators/excel-export.generator.js';
import { CsvExportGenerator } from '../generators/csv-export.generator.js';
import { PdfExportGenerator } from '../generators/pdf-export.generator.js';
import { ReportDataService } from './report-data.service.js';
import { AuditLogsService } from '../../../audit-logs/audit-logs.service.js';
import { getRequestInfo } from '../../../../common/request-info.js';

import type { Request } from 'express';

@Injectable()
export class ReportExportService {
  constructor(
    private readonly reportDataService: ReportDataService,
    private readonly excelGenerator: ExcelExportGenerator,
    private readonly csvGenerator: CsvExportGenerator,
    private readonly pdfGenerator: PdfExportGenerator,
    private readonly auditLogsService: AuditLogsService,
  ) {}

  async export(
    reportKey: ReportExportKey,
    format: ReportExportFormat,
    filters: Record<string, unknown>,
    actorUserId: string,
    request: Request & { requestId?: string },
  ): Promise<ReportExportResult> {
    // Retrieve report data
    const reportData = await this.reportDataService.getReportData(
      reportKey,
      filters,
    );

    // Generate file based on format
    let buffer: Buffer;
    let contentType: string;
    let extension: string;

    switch (format) {
      case ReportExportFormat.XLSX:
        buffer = await this.excelGenerator.generate(reportData);
        contentType =
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
        extension = 'xlsx';
        break;
      case ReportExportFormat.CSV:
        buffer = this.csvGenerator.generate(reportData);
        contentType = 'text/csv; charset=utf-8';
        extension = 'csv';
        break;
      case ReportExportFormat.PDF:
        buffer = await this.pdfGenerator.generate(reportData);
        contentType = 'application/pdf';
        extension = 'pdf';
        break;
      default:
        throw new BadRequestException(
          `Unsupported export format: ${format}`,
        );
    }

    const timestamp = reportData.generatedAt
      .toISOString()
      .replace(/[-:]/g, '')
      .slice(0, 13);
    const filename = `report-${reportKey.toLowerCase()}-${timestamp}.${extension}`;

    // Record audit log
    await this.auditLogsService.record({
      actorUserId,
      action: 'REPORT_EXPORT',
      entityType: 'REPORT_EXPORT',
      entityId: filename,
      description: `Exported ${reportKey} report as ${format}.`,
      metadata: {
        reportKey,
        format,
        filters,
        recordCount: reportData.rows.length,
        ...getRequestInfo(request),
      },
    });

    return {
      filename,
      contentType,
      format,
      buffer,
    };
  }
}
