export interface QuizAnalyticsFilter {
  startDate?: Date;
  endDateExclusive?: Date;
  batchId?: string;
}

export interface QuizAnalyticsOverview {
  quizId: string;
  courseId: string;
  enrolledStudents: number;
  attemptedStudents: number;
  notAttemptedStudents: number;
  totalAttempts: number;
  completedAttempts: number;
  inProgressAttempts: number;
  pendingGradingAttempts: number;
  gradedPublishedAttempts: number;
  averageScorePercentage: number;
  highestScorePercentage: number;
  lowestScorePercentage: number;
  passRate: number;
  failRate: number;
  completionRate: number;
}

export interface QuizCourseSummary {
  totalQuizzes: number;
  publishedQuizzes: number;
  totalAttempts: number;
  attemptedStudents: number;
  enrolledStudents: number;
  completedAttempts: number;
  inProgressAttempts: number;
  pendingGradingAttempts: number;
  gradedPublishedAttempts: number;
  averageScorePercentage: number;
  passRate: number;
  failRate: number;
  completionRate: number;
}

export interface QuizCourseQuizAnalyticsRow {
  quizId: string;
  title: string;
  status: string;
  totalAttempts: number;
  attemptedStudents: number;
  completedAttempts: number;
  inProgressAttempts: number;
  pendingGradingAttempts: number;
  gradedPublishedAttempts: number;
  averageScorePercentage: number;
  passRate: number;
  failRate: number;
}

export interface QuizCourseAnalytics {
  courseId: string;
  summary: QuizCourseSummary;
  quizzes: QuizCourseQuizAnalyticsRow[];
  total: number;
}
