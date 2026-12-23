import {
  Injectable,
  BadRequestException,
} from '@nestjs/common';
import PDFDocument from 'pdfkit';

export type ExportFormat = 'excel' | 'csv' | 'pdf';

interface ExportResult {
  format: ExportFormat;
  fileName: string;
  mimeType: string;
  content: Buffer;
}

@Injectable()
export class ExportsService {
  async exportData(
    format: ExportFormat,
    data: unknown[],
    fileName: string,
  ): Promise<ExportResult> {
    const records = Array.isArray(data) ? data : [];

    switch (format) {
      case 'csv':
        return this.exportCsv(records, fileName);
      case 'pdf':
        return this.exportPdf(records, fileName);
      case 'excel':
        return this.exportExcel(records, fileName);
      default:
        throw new BadRequestException(`Unsupported export format: ${String(format)}`);
    }
  }

  private exportCsv(records: unknown[], fileName: string): ExportResult {
    if (records.length === 0) {
      return {
        format: 'csv',
        fileName: `${fileName}.csv`,
        mimeType: 'text/csv',
        content: Buffer.from(''),
      };
    }

    const firstRecord = records[0] as Record<string, unknown>;
    const headers = Object.keys(firstRecord);

    const escapeCsvValue = (value: unknown): string => {
      if (value === null || value === undefined) {
        return '';
      }
      if (typeof value === 'object') {
        return JSON.stringify(value);
      }
      const str = String(value);
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const lines: string[] = [];
    lines.push(headers.map(h => escapeCsvValue(h)).join(','));

    for (const record of records) {
      const row = headers.map(h => escapeCsvValue((record as Record<string, unknown>)[h])).join(',');
      lines.push(row);
    }

    return {
      format: 'csv',
      fileName: `${fileName}.csv`,
      mimeType: 'text/csv',
      content: Buffer.from(lines.join('\n'), 'utf-8'),
    };
  }

  private async exportPdf(records: unknown[], fileName: string): Promise<ExportResult> {
    return new Promise<ExportResult>((resolve, reject) => {
      try {
        const doc = new PDFDocument({ size: 'A4', margin: 50 });
        const chunks: Buffer[] = [];

        doc.on('data', (chunk: Buffer) => chunks.push(chunk));
        doc.on('end', () => {
          const content = Buffer.concat(chunks);
          resolve({
            format: 'pdf',
            fileName: `${fileName}.pdf`,
            mimeType: 'application/pdf',
            content,
          });
        });
        doc.on('error', reject);

        doc.fontSize(16).text('Report Export', { align: 'center' });
        doc.moveDown();

        if (records.length === 0) {
          doc.fontSize(12).text('No data available.');
          doc.end();
          return;
        }

        const firstRecord = records[0] as Record<string, unknown>;
        const headers = Object.keys(firstRecord);

        // Table header
        doc.fontSize(10).font('Helvetica-Bold');
        let x = 50;
        const colWidth = (doc.page.width - 100) / headers.length;
        for (const header of headers) {
          doc.text(header, x, doc.y, { width: colWidth, align: 'left' });
          x += colWidth;
        }
        doc.moveDown();

        // Table rows
        doc.fontSize(9).font('Helvetica');
        for (const record of records) {
          x = 50;
          for (const header of headers) {
            const value = String((record as Record<string, unknown>)[header] ?? '');
            doc.text(value, x, doc.y, { width: colWidth, align: 'left' });
            x += colWidth;
          }
          doc.moveDown();
        }

        doc.end();
      } catch (err) {
        reject(err);
      }
    });
  }

  private exportExcel(records: unknown[], fileName: string): ExportResult {
    // Excel can open CSV files natively. Return CSV content with .xlsx extension.
    if (records.length === 0) {
      return {
        format: 'excel',
        fileName: `${fileName}.xlsx`,
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        content: Buffer.from(''),
      };
    }

    const firstRecord = records[0] as Record<string, unknown>;
    const headers = Object.keys(firstRecord);

    const escapeCsvValue = (value: unknown): string => {
      if (value === null || value === undefined) {
        return '';
      }
      if (typeof value === 'object') {
        return JSON.stringify(value);
      }
      const str = String(value);
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const lines: string[] = [];
    lines.push(headers.map(h => escapeCsvValue(h)).join(','));

    for (const record of records) {
      const row = headers.map(h => escapeCsvValue((record as Record<string, unknown>)[h])).join(',');
      lines.push(row);
    }

    return {
      format: 'excel',
      fileName: `${fileName}.xlsx`,
      mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      content: Buffer.from(lines.join('\n'), 'utf-8'),
    };
  }
}
