export interface WorkforceOverview {
  totalWorkforce: number;
  totalStaff: number;
  totalTrainers: number;
  activeStaff: number;
  inactiveStaff: number;
  activeTrainers: number;
  inactiveTrainers: number;
}

export interface StaffOverview {
  totalStaff: number;
  activeStaff: number;
  inactiveStaff: number;
}

export interface TrainerOverview {
  totalTrainers: number;
  activeTrainers: number;
  inactiveTrainers: number;
}

export interface DepartmentDistribution {
  departmentId: string | null;
  departmentName: string;
  totalStaff: number;
  totalTrainers: number;
}

export interface EmploymentStatusDistribution {
  employmentStatus: string;
  totalStaff: number;
  totalTrainers: number;
}

export interface TrainerWorkload {
  trainerId: string;
  trainerName: string;
  assignedCourses: number;
  assignedBatches: number;
  totalAssignments: number;
}

export interface TrainerActivity {
  trainerId: string;
  trainerName: string;
  completedSessions: number;
  upcomingSessions: number;
}

export interface WorkforceTrend {
  period: string;
  totalStaff: number;
  totalTrainers: number;
}

export interface WorkforceGrowthReport {
  currentPeriod: number;
  previousPeriod: number;
  growthPercentage: number | null;
}
