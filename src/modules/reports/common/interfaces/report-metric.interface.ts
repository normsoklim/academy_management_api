export interface ReportMetric {
  key: string;
  label: string;
  value: number;
  previousValue?: number;
  percentageChange?: number;
  unit?: string;
}
