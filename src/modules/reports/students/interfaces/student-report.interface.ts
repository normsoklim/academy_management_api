export interface StudentOverview {
  totalStudents: number;
  activeStudents: number;
  inactiveStudents: number;
  newStudents: number;
}

export interface StudentRegistrationTrend {
  period: string;
  totalStudents: number;
}

export interface StudentStatusDistribution {
  status: string;
  totalStudents: number;
}

export interface StudentDepartmentDistribution {
  departmentId: string | null;
  departmentName: string;
  totalStudents: number;
}

export interface StudentAcademicYearDistribution {
  academicYear: string;
  totalStudents: number;
}

export interface StudentGenderDistribution {
  gender: string;
  totalStudents: number;
}

export interface StudentGrowthReport {
  currentPeriod: number;
  previousPeriod: number;
  growth: number;
  growthPercentage: number | null;
}
