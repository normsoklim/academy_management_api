import { Test, TestingModule } from '@nestjs/testing';

import { ReportExportService } from './report-export.service.js';
import { ReportDataService } from './report-data.service.js';
import { ExcelExportGenerator } from '../generators/excel-export.generator.js';
import { CsvExportGenerator } from '../generators/csv-export.generator.js';
import { PdfExportGenerator } from '../generators/pdf-export.generator.js';
import { AuditLogsService } from '../../../audit-logs/audit-logs.service.js';
import { ReportExportKey, ReportExportFormat } from '../dto/create-report-export.dto.js';

describe('ReportExportService', () => {
  let service: ReportExportService;
  let reportDataService: { getReportData: any };
  let excelGenerator: { generate: any };
  let csvGenerator: { generate: any };
  let pdfGenerator: { generate: any };
  let auditLogsService: { record: any };

  const mockRequest = {
    user: { id: 'user-1', email: 'test@example.com' },
    headers: {},
    ip: '127.0.0.1',
  } as any;

  beforeEach(async () => {
    vi.clearAllMocks();

    reportDataService = { getReportData: vi.fn() };
    excelGenerator = { generate: vi.fn() };
    csvGenerator = { generate: vi.fn() };
    pdfGenerator = { generate: vi.fn() };
    auditLogsService = { record: vi.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ReportExportService,
        { provide: ReportDataService, useValue: reportDataService },
        { provide: ExcelExportGenerator, useValue: excelGenerator },
        { provide: CsvExportGenerator, useValue: csvGenerator },
        { provide: PdfExportGenerator, useValue: pdfGenerator },
        { provide: AuditLogsService, useValue: auditLogsService },
      ],
    }).compile();

    service = module.get(ReportExportService);
  });

  describe('export - CSV', () => {
    it('exports CSV report successfully', async () => {
      reportDataService.getReportData.mockResolvedValue({
        title: 'Test Report',
        reportKey: ReportExportKey.STUDENTS,
        generatedAt: new Date('2026-12-22T10:00:00Z'),
        filters: { startDate: '2026-12-01', endDate: '2026-12-22' },
        columns: [
          { header: 'Metric', key: 'metric', width: 25 },
          { header: 'Value', key: 'value', width: 20 },
        ],
        rows: [{ metric: 'Total', value: 100 }],
        summary: { total: '100' },
      });

      csvGenerator.generate.mockReturnValue(Buffer.from('mock-csv-content'));

      const result = await service.export(
        ReportExportKey.STUDENTS,
        ReportExportFormat.CSV,
        { startDate: '2026-12-01', endDate: '2026-12-22' },
        'user-1',
        mockRequest,
      );

      expect(result.filename).toContain('students');
      expect(result.filename).toMatch(/\.csv$/);
      expect(result.format).toBe('CSV');
      expect(result.contentType).toBe('text/csv; charset=utf-8');
      expect(Buffer.isBuffer(result.buffer)).toBe(true);
      expect(auditLogsService.record).toHaveBeenCalledWith({
        actorUserId: 'user-1',
        action: 'REPORT_EXPORT',
        entityType: 'REPORT_EXPORT',
        entityId: result.filename,
        description: 'Exported STUDENTS report as CSV.',
        metadata: {
          reportKey: ReportExportKey.STUDENTS,
          format: ReportExportFormat.CSV,
          filters: { startDate: '2026-12-01', endDate: '2026-12-22' },
          recordCount: 1,
          ipAddress: '127.0.0.1',
          userAgent: null,
          requestId: null,
        },
      });
    });
  });

  describe('export - XLSX', () => {
    it('exports Excel report successfully', async () => {
      reportDataService.getReportData.mockResolvedValue({
        title: 'Test Report',
        reportKey: ReportExportKey.REVENUE,
        generatedAt: new Date('2026-12-22T10:00:00Z'),
        filters: { currency: 'USD' },
        columns: [
          { header: 'Currency', key: 'currency', width: 15 },
          { header: 'Gross Revenue', key: 'grossRevenue', width: 20 },
        ],
        rows: [{ currency: 'USD', grossRevenue: 12500 }],
        summary: null,
      });

      excelGenerator.generate.mockResolvedValue(Buffer.from('mock-xlsx-content'));

      const result = await service.export(
        ReportExportKey.REVENUE,
        ReportExportFormat.XLSX,
        { currency: 'USD' },
        'user-1',
        mockRequest,
      );

      expect(result.filename).toContain('revenue');
      expect(result.filename).toMatch(/\.xlsx$/);
      expect(result.format).toBe('XLSX');
      expect(result.contentType).toBe(
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      );
      expect(Buffer.isBuffer(result.buffer)).toBe(true);
      expect(excelGenerator.generate).toHaveBeenCalled();
    });
  });

  describe('export - PDF', () => {
    it('exports PDF report successfully', async () => {
      reportDataService.getReportData.mockResolvedValue({
        title: 'Test Report',
        reportKey: ReportExportKey.CERTIFICATES,
        generatedAt: new Date('2026-12-22T10:00:00Z'),
        filters: {},
        columns: [
          { header: 'Metric', key: 'metric', width: 25 },
          { header: 'Value', key: 'value', width: 20 },
        ],
        rows: [{ metric: 'Issued', value: 300 }],
        summary: null,
      });

      pdfGenerator.generate.mockResolvedValue(Buffer.from('mock-pdf-content'));

      const result = await service.export(
        ReportExportKey.CERTIFICATES,
        ReportExportFormat.PDF,
        {},
        'user-1',
        mockRequest,
      );

      expect(result.filename).toContain('certificates');
      expect(result.filename).toMatch(/\.pdf$/);
      expect(result.format).toBe('PDF');
      expect(result.contentType).toBe('application/pdf');
      expect(Buffer.isBuffer(result.buffer)).toBe(true);
      expect(pdfGenerator.generate).toHaveBeenCalled();
    });
  });

  describe('export - unsupported format', () => {
    it('throws BadRequestException for unsupported format', async () => {
      await expect(
        service.export(
          ReportExportKey.STUDENTS,
          'INVALID' as ReportExportFormat,
          {},
          'user-1',
          mockRequest,
        ),
      ).rejects.toThrow('Unsupported export format: INVALID');
    });
  });

  describe('export - report data service error', () => {
    it('propagates error from report data service', async () => {
      reportDataService.getReportData.mockRejectedValue(
        new Error('Report not found'),
      );

      await expect(
        service.export(
          ReportExportKey.STUDENTS,
          ReportExportFormat.CSV,
          {},
          'user-1',
          mockRequest,
        ),
      ).rejects.toThrow('Report not found');
    });
  });
});
