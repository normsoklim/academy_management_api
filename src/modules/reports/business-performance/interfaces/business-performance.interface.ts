export interface BusinessPerformanceOverview {
  students: {
    total: number;
    active: number;
    new: number;
  };

  enrollments: {
    total: number;
    active: number;
    completed: number;
  };

  revenue: {
    currency: string;
    grossRevenue: number;
    refunds: number;
    netRevenue: number;
    outstandingBalance: number;
  };

  courses: {
    total: number;
    active: number;
  };

  memberships: {
    total: number;
    active: number;
    expired: number;
  };

  certificates: {
    issued: number;
    revoked: number;
  };

  lms: {
    activeLearners: number;
    averageProgress: number;
  };

  events: {
    total: number;
    approvedRegistrations: number;
  };

  workforce: {
    totalStaff: number;
    totalTrainers: number;
  };
}

export interface BusinessPerformanceTrend {
  period: string;
  newStudents: number;
  newEnrollments: number;
  netRevenue: number;
  certificatesIssued: number;
  approvedEventRegistrations: number;
}

export interface BusinessPerformanceComparison {
  currentPeriod: Record<string, number | null>;
  previousPeriod: Record<string, number | null>;
  percentageChanges: Record<string, number | null>;
}
