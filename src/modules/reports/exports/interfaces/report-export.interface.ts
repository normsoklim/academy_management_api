import {
  ReportExportFormat,
  ReportExportKey,
} from '../dto/create-report-export.dto.js';

export interface ReportExportColumn {
  header: string;
  key: string;
  width?: number;
}

export interface ReportExportData {
  title: string;
  reportKey: ReportExportKey;
  generatedAt: Date;
  filters: Record<string, unknown>;
  columns: ReportExportColumn[];
  rows: Record<string, unknown>[];
  summary?: Record<string, string | number>;
}

export interface ReportExportResult {
  filename: string;
  contentType: string;
  format: ReportExportFormat;
  buffer: Buffer;
}
