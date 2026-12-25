import { QuizAttemptStatus } from '../../../enums/quiz-attempt-status.enum.js';
import { QuizGradingStatus } from '../../../common/enums/quiz-grading-status.enum.js';

export class QuizAnalyticsPaginationDto {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export class QuizAnalyticsOverviewResponseDto {
  quizId: string;
  courseId: string;
  filters: Record<string, unknown>;
  generatedAt: Date;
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
  policy: {
    bestAttemptForPassStatus: boolean;
    unpublishedResultsExcluded: boolean;
    inProgressNotFailed: boolean;
  };
}

export class QuizStudentAnalyticsRowDto {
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
  passStatus: 'PASSED' | 'FAILED' | 'NOT_GRADED';
  bestPublishedAttemptId: string | null;
  latestAttemptAt: Date | null;
  latestPublishedAttemptAt: Date | null;
}

export class QuizStudentAnalyticsResponseDto {
  quizId: string;
  filters: Record<string, unknown>;
  generatedAt: Date;
  policy: {
    bestPublishedAttemptForPassStatus: boolean;
    publishedScoresOnly: boolean;
    inProgressNotFailed: boolean;
  };
  data: QuizStudentAnalyticsRowDto[];
  pagination: QuizAnalyticsPaginationDto;
}

export class QuizQuestionOptionDistributionDto {
  optionId: string;
  optionText: string;
  selectedCount: number;
}

export class QuizQuestionAnalyticsRowDto {
  contextKey: string;
  questionId: string;
  questionText: string;
  questionType: string;
  marks: number;
  totalPresented: number;
  answeredCount: number;
  unansweredCount: number;
  correctCount: number;
  incorrectCount: number;
  pendingGradingCount: number;
  accuracyPercentage: number;
  averageMarks: number | null;
  optionDistribution: QuizQuestionOptionDistributionDto[];
}

export class QuizQuestionAnalyticsResponseDto {
  quizId: string;
  filters: Record<string, unknown>;
  generatedAt: Date;
  data: QuizQuestionAnalyticsRowDto[];
  pagination: QuizAnalyticsPaginationDto;
}

export class QuizAttemptAnalyticsRowDto {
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

export class QuizAttemptAnalyticsResponseDto {
  quizId: string;
  filters: Record<string, unknown>;
  generatedAt: Date;
  data: QuizAttemptAnalyticsRowDto[];
  pagination: QuizAnalyticsPaginationDto;
}

export class QuizCourseSummaryDto {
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

export class QuizCourseQuizRowDto {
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

export class QuizCourseAnalyticsResponseDto {
  courseId: string;
  filters: Record<string, unknown>;
  generatedAt: Date;
  summary: QuizCourseSummaryDto;
  quizzes: QuizCourseQuizRowDto[];
  pagination: QuizAnalyticsPaginationDto;
}

export class QuizAnalyticsExportResponseDto {
  background: boolean;
  filename: string;
  format: string;
  contentType: string;
  rowCount: number;
  downloadUrl?: string;
  expiresAt?: Date;
  /**
   * Present only when object storage is not configured. Clients should prefer
   * `downloadUrl` when it is returned.
   */
  contentBase64?: string;
}
