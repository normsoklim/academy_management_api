export interface ReportChartItem {
  label: string;
  value: number;
}

export interface ReportChart {
  title: string;
  data: ReportChartItem[];
}
