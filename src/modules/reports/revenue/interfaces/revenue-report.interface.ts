export interface RevenueOverview {
  currency: string;
  grossRevenue: number;
  refundedAmount: number;
  netRevenue: number;
  outstandingBalance: number;
}

export interface RevenueTrend {
  period: string;
  currency: string;
  grossRevenue: number;
  refundedAmount: number;
  netRevenue: number;
}

export interface PaymentStatusDistribution {
  status: string;
  currency: string;
  totalPayments: number;
  totalAmount: number;
}

export interface PaymentMethodDistribution {
  paymentMethod: string;
  currency: string;
  totalPayments: number;
  totalRevenue: number;
}

export interface OutstandingBalanceReport {
  currency: string;
  totalOutstanding: number;
  unpaidCount: number;
  overdueCount: number;
}

export interface RefundReport {
  totalRefunds: number;
  refundedAmount: number;
}

export interface RevenueGrowthReport {
  currentPeriodRevenue: number;
  previousPeriodRevenue: number;
  growth: number;
  growthPercentage: number | null;
}
