import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { QuizzesController } from './quizzes.controller.js';
import { QuizzesService } from './quizzes.service.js';
import { QuizAttemptExpiryService } from './quiz-attempt-expiry.service.js';

import { Quiz } from '../entities/quiz.entity.js';
import { QuizQuestion } from '../entities/quiz-question.entity.js';
import { QuizQuestionOption } from '../entities/quiz-question-option.entity.js';
import { QuizQuestionMap } from './entities/quiz-question-map.entity.js';
import { QuizAttempt } from '../entities/quiz-attempt.entity.js';
import { QuizAttemptQuestion } from './entities/quiz-attempt-question.entity.js';
import { QuizAnswer } from '../entities/quiz-answer.entity.js';
import { QuizAttemptSelectedOption } from './entities/quiz-attempt-selected-option.entity.js';
import { QuizAnswerGradeHistory } from './entities/quiz-answer-grade-history.entity.js';
import { StudentLmsAccess } from '../entities/student-lms-access.entity.js';
import { Student } from '../../students/entities/student.entity.js';
import { Lesson } from '../entities/lesson.entity.js';
import { BatchLearningSetting } from '../entities/batch-learning-setting.entity.js';
import { BatchLessonAvailability } from '../entities/batch-lesson-availability.entity.js';

import { AuditLogsModule } from '../../audit-logs/audit-logs.module.js';
import { NotificationsModule } from '../../notifications/notifications.module.js';
import { LmsAccessValidationService } from '../services/lms-access-validation.service.js';
import { LmsAuthorizationModule } from '../authorization/lms-authorization.module.js';
import { AnalyticsModule } from './analytics/analytics.module.js';
import { UserRole } from '../../roles/entities/user-role.entity.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Quiz,
      QuizQuestion,
      QuizQuestionOption,
      QuizQuestionMap,
      QuizAttempt,
      QuizAttemptQuestion,
      QuizAnswer,
      QuizAttemptSelectedOption,
      QuizAnswerGradeHistory,
      StudentLmsAccess,
      Student,
      Lesson,
      BatchLearningSetting,
      BatchLessonAvailability,
      UserRole
    ]),
    AuditLogsModule,
    NotificationsModule,
    LmsAuthorizationModule,
    AnalyticsModule,
  ],
  controllers: [QuizzesController],
  providers: [
    QuizzesService,
    QuizAttemptExpiryService,
    LmsAccessValidationService,
  ],
  exports: [QuizzesService],
})
export class QuizzesModule {}

