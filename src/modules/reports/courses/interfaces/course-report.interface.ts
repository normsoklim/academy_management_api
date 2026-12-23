export interface CourseOverview {
  totalCourses: number;
  activeCourses: number;
  inactiveCourses: number;
}

export interface CoursePopularity {
  courseId: string;
  courseName: string;
  totalEnrollments: number;
  activeEnrollments: number;
  completedEnrollments: number;
}

export interface CoursePerformance {
  courseId: string;
  courseName: string;
  totalEnrollments: number;
  activeEnrollments: number;
  completedEnrollments: number;
  cancelledEnrollments: number;
  completionRate: number | null;
}

export interface CourseBatchPerformance {
  batchId: string;
  batchName: string;
  totalEnrollments: number;
  completedEnrollments: number;
  completionRate: number;
}

export interface CourseRevenue {
  courseId: string;
  courseName: string;
  currency: string;
  grossRevenue: number;
  refundedAmount: number;
  netRevenue: number;
}

export interface CourseGrowth {
  courseId: string;
  courseName: string;
  currentPeriod: number;
  previousPeriod: number;
  growth: number;
  growthPercentage: number | null;
}

export interface CourseComparison {
  courseId: string;
  courseName: string;
  totalEnrollments: number;
  activeEnrollments: number;
  completedEnrollments: number;
  cancelledEnrollments: number;
  completionRate: number | null;
  cancellationRate: number | null;
  netRevenue: number;
}
