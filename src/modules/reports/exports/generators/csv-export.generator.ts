import { stringify } from 'csv-stringify/sync';

import { ReportExportData } from '../interfaces/report-export.interface.js';

export class CsvExportGenerator {
  generate(data: ReportExportData): Buffer {
    const lines: string[] = [];

    // Title
    lines.push(`Report: ${data.title}`);
    lines.push(`Generated: ${data.generatedAt.toLocaleString()}`);

    // Filters
    if (data.filters && Object.keys(data.filters).length > 0) {
      const filterStr = Object.entries(data.filters)
        .filter(([, v]) => v != null && v !== '')
        .map(([k, v]) => `${k}=${v}`)
        .join(', ');
      lines.push(`Filters: ${filterStr}`);
    }

    lines.push(''); // blank line

    // Summary
    if (data.summary) {
      for (const [key, value] of Object.entries(data.summary)) {
        lines.push(`${key},${value}`);
      }
      lines.push(''); // blank line
    }

    // Header row
    const headers = data.columns.map((c) => c.header);
    const rows = data.rows.map((row) =>
      data.columns.map((c) => this.escapeCsvValue(row[c.key] ?? ''))
    );

    const allRows = [headers, ...rows];
    const csvContent = stringify(allRows, { header: false });

    return Buffer.from(`${lines.join('\n')}\n${csvContent}`, 'utf-8');
  }

  private escapeCsvValue(value: unknown): string {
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
  }
}
