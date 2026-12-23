export interface DashboardOverview {
  students: {
    total: number;
    active: number;
    inactive: number;
    new: number;
  };

  enrollments: {
    total: number;
    active: number;
    completed: number;
    cancelled: number;
  };

  revenue: {
    grossRevenue: number;
    refundedAmount: number;
    netRevenue: number;
    outstandingBalance: number;
    currency: string;
  };

  courses: {
    total: number;
    active: number;
    inactive: number;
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
    completionRate: number;
  };

  events: {
    total: number;
    published: number;
    registrations: number;
    approvedRegistrations: number;
  };

  staffTrainers: {
    total: number;
    active: number;
  };
}

export interface StudentKpis {
  total: number;
  active: number;
  inactive: number;
  new: number;
}

export interface EnrollmentKpis {
  total: number;
  active: number;
  completed: number;
  cancelled: number;
}

export interface RevenueKpis {
  grossRevenue: number;
  refundedAmount: number;
  netRevenue: number;
  outstandingBalance: number;
  currency: string;
}

export interface CourseKpis {
  total: number;
  active: number;
  inactive: number;
}

export interface MembershipKpis {
  total: number;
  active: number;
  expired: number;
}

export interface CertificateKpis {
  issued: number;
  revoked: number;
}

export interface LmsKpis {
  activeLearners: number;
  completionRate: number;
}

export interface EventKpis {
  total: number;
  published: number;
  registrations: number;
  approvedRegistrations: number;
}

export interface StaffTrainerKpis {
  total: number;
  active: number;
}
