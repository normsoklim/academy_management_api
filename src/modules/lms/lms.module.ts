import { forwardRef, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { LearningModule } from './entities/learning-module.entity.js';
import { Lesson } from './entities/lesson.entity.js';
import { LearningMaterial } from './entities/learning-material.entity.js';
import { BatchLearningSetting } from './entities/batch-learning-setting.entity.js';
import { BatchLessonAvailability } from './entities/batch-lesson-availability.entity.js';
import { StudentLmsAccess } from './entities/student-lms-access.entity.js';
import { LessonProgress } from './entities/lesson-progress.entity.js';
import { Assignment } from './entities/assignment.entity.js';
import { BatchAssignmentSetting } from './entities/batch-assignment-setting.entity.js';
import { AssignmentSubmission } from './entities/assignment-submission.entity.js';
import { AssignmentSubmissionFile } from './entities/assignment-submission-file.entity.js';
import { Quiz } from './entities/quiz.entity.js';
import { BatchQuizSetting } from './entities/batch-quiz-setting.entity.js';
import { QuizQuestion } from './entities/quiz-question.entity.js';
import { QuizQuestionOption } from './entities/quiz-question-option.entity.js';
import { QuizAttempt } from './entities/quiz-attempt.entity.js';
import { QuizAnswer } from './entities/quiz-answer.entity.js';
import { BatchTrainer } from '../batches/entities/batch-trainer.entity.js';

import { Course } from '../courses/entities/course.entity.js';
import { Batch } from '../batches/entities/batch.entity.js';
import { Enrollment } from '../enrollments/entities/enrollment.entity.js';
import { Student } from '../students/entities/student.entity.js';
import { User } from '../users/entities/user.entity.js';

import { LearningModulesController } from './controllers/learning-modules.controller.js';
import { LearningModulesService } from './services/learning-modules.service.js';

import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { PermissionsModule } from '../permissions/permissions.module.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      LearningModule,
      Lesson,
      LearningMaterial,
      BatchLearningSetting,
      BatchLessonAvailability,
      StudentLmsAccess,
      LessonProgress,
      Assignment,
      BatchAssignmentSetting,
      AssignmentSubmission,
      AssignmentSubmissionFile,
      Quiz,
      BatchQuizSetting,
      QuizQuestion,
      QuizQuestionOption,
      QuizAttempt,
      QuizAnswer,
      BatchTrainer,
      Course,
      Batch,
      Enrollment,
      Student,
      User,
    ]),
    forwardRef(() => AuditLogsModule),
    forwardRef(() => PermissionsModule),
  ],
  controllers: [LearningModulesController],
  providers: [LearningModulesService],
  exports: [TypeOrmModule, LearningModulesService],
})
export class LmsModule {}
