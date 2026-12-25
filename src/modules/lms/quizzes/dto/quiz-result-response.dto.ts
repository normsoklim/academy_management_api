import { QuizGradingStatus } from '../../common/enums/quiz-grading-status.enum.js';

export class QuizResultResponseDto {
  attemptId: string;

  quizId: string;

  attemptNumber: number;

  totalMarks: string;

  marksObtained: string;

  percentage: number;

  isPassed: boolean;

  gradingStatus: QuizGradingStatus;

  resultPublishedAt: Date;
}
