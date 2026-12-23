export interface EnrollmentOverview {
  totalEnrollments: number;
  activeEnrollments: number;
  completedEnrollments: number;
  cancelledEnrollments: number;
  pendingEnrollments: number;
}

export interface EnrollmentTrend {
  period: string;
  totalEnrollments: number;
}

export interface EnrollmentDistribution {
  id: string;
  name: string;
  totalEnrollments: number;
}

export interface EnrollmentCompletionReport {
  totalEligible: number;
  completed: number;
  inProgress: number;
  completionRate: number;
}

export interface EnrollmentCancellationReport {
  totalCancelled: number;
  cancellationRate: number;
}

export interface EnrollmentGrowthReport {
  currentPeriod: number;
  previousPeriod: number;
  growth: number;
  growthPercentage: number | null;
}
