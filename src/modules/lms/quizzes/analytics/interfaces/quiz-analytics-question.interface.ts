export interface QuizQuestionOptionDistribution {
  optionId: string;
  optionText: string;
  selectedCount: number;
}

export interface QuizQuestionAnalyticsRow {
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
  optionDistribution: QuizQuestionOptionDistribution[];
}

export interface QuizQuestionAnalyticsPage {
  data: QuizQuestionAnalyticsRow[];
  total: number;
}
