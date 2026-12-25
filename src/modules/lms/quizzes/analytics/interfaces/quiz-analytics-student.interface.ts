import { QuizAttemptStatus } from '../../../enums/quiz-attempt-status.enum.js';
import { QuizGradingStatus } from '../../../common/enums/quiz-grading-status.enum.js';

export type StudentPassStatus = 'PASSED' | 'FAILED' | 'NOT_GRADED';

export interface QuizStudentPerformanceRow {
  studentId: string;
  studentCode: string;
  firstName: string;
  lastName: string;
  email: string | null;
  totalAttempts: number;
  completedAttempts: number;
  inProgressAttempts: number;
  gradedPublishedAttempts: number;
  bestScorePercentage: number | null;
  averageScorePercentage: number | null;
  passStatus: StudentPassStatus;
  bestPublishedAttemptId: string | null;
  latestAttemptAt: Date | null;
  latestPublishedAttemptAt: Date | null;
}

export interface QuizStudentPerformancePage {
  data: QuizStudentPerformanceRow[];
  total: number;
}

export interface QuizAttemptAnalyticsRow {
  attemptId: string;
  quizId: string;
  studentId: string;
  studentCode: string;
  studentName: string;
  attemptNumber: number;
  status: QuizAttemptStatus;
  gradingStatus: QuizGradingStatus;
  isPublished: boolean;
  startedAt: Date;
  submittedAt: Date | null;
  expiresAt: Date | null;
  resultPublishedAt: Date | null;
  marksObtained: string | null;
  totalMarks: string | null;
  percentage: number | null;
  isPassed: boolean | null;
}

export interface QuizAttemptAnalyticsPage {
  data: QuizAttemptAnalyticsRow[];
  total: number;
}
