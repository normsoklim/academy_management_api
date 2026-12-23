export interface LmsOverview {
  totalLearners: number;
  activeLearners: number;
  totalLearningModules: number;
  totalLessons: number;
  completedLessons: number;
  inProgressLessons: number;
  averageProgress: number;
}

export interface LmsActivityTrend {
  period: string;
  activeLearners: number;
  completedLessons: number;
}

export interface LmsLessonCompletion {
  totalLessons: number;
  completedLessons: number;
  inProgressLessons: number;
  notStartedLessons: number;
  completionRate: number;
}

export interface LmsProgressReport {
  totalLearners: number;
  averageProgress: number;
  completedLearners: number;
  learnersInProgress: number;
}

export interface LmsModulePerformance {
  moduleId: string;
  moduleName: string;
  totalLearners: number;
  completedLessons: number;
  totalApplicableLessons: number;
  averageProgress: number;
}

export interface LmsCoursePerformance {
  courseId: string;
  courseName: string;
  totalLearners: number;
  averageProgress: number;
}

export interface LmsBatchPerformance {
  batchId: string;
  batchName: string;
  totalLearners: number;
  averageProgress: number;
}

export interface LmsStudentProgress {
  studentId: string;
  studentName: string;
  totalApplicableLessons: number;
  completedLessons: number;
  progressPercentage: number;
  lastActivityAt: Date | null;
}

export interface LmsVideoEngagement {
  totalVideos: number;
  totalViews: number;
  completedViews: number;
  averageWatchPercentage: number;
}

export interface LmsEngagementReport {
  activeLearners: number;
  inactiveLearners: number;
  averageLearningTimeMinutes: number | null;
  lastActivityAt: Date | null;
}
