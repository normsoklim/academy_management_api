export interface DashboardKpi {
  students: {
    total: number;
    active: number;
    inactive: number;
    newThisPeriod: number;
  };

  enrollments: {
    total: number;
    active: number;
    completed: number;
    cancelled: number;
  };

  revenue: {
    gross: number;
    refunded: number;
    net: number;
    outstanding: number;
    currency: string;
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
    totalIssued: number;
    totalRevoked: number;
  };

  lms: {
    activeLearners: number;
    completedLessons: number;
    completionRate: number;
  };

  events: {
    total: number;
    published: number;
    approvedRegistrations: number;
  };

  trainers: {
    total: number;
    active: number;
  };
}
