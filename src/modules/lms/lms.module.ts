import { forwardRef, Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { LearningModule } from './entities/learning-module.entity.js';
import { Lesson } from './entities/lesson.entity.js';
import { LearningMaterial } from './entities/learning-material.entity.js';
import { BatchLearningSetting } from './entities/batch-learning-setting.entity.js';
import { BatchLessonAvailability } from './entities/batch-lesson-availability.entity.js';
import { StudentLmsAccess } from './entities/student-lms-access.entity.js';
import { LessonProgress } from './entities/lesson-progress.entity.js';
import { LessonVideo } from './entities/lesson-video.entity.js';
import { Assignment } from './entities/assignment.entity.js';
import { BatchAssignmentSetting } from './entities/batch-assignment-setting.entity.js';
import { AssignmentSubmission } from './entities/assignment-submission.entity.js';
import { AssignmentSubmissionFile } from './entities/assignment-submission-file.entity.js';
import { AssignmentAttachment } from './entities/assignment-attachment.entity.js';
import { Quiz } from './entities/quiz.entity.js';
import { BatchQuizSetting } from './entities/batch-quiz-setting.entity.js';
import { QuizQuestion } from './entities/quiz-question.entity.js';
import { QuizQuestionOption } from './entities/quiz-question-option.entity.js';
import { QuizAttempt } from './entities/quiz-attempt.entity.js';
import { QuizAnswer } from './entities/quiz-answer.entity.js';
import { QuizQuestionMap } from './quizzes/entities/quiz-question-map.entity.js';
import { QuizAttemptQuestion } from './quizzes/entities/quiz-attempt-question.entity.js';
import { QuizAttemptSelectedOption } from './quizzes/entities/quiz-attempt-selected-option.entity.js';
import { BatchTrainer } from '../batches/entities/batch-trainer.entity.js';

import { Course } from '../courses/entities/course.entity.js';
import { Batch } from '../batches/entities/batch.entity.js';
import { Enrollment } from '../enrollments/entities/enrollment.entity.js';
import { Student } from '../students/entities/student.entity.js';
import { User } from '../users/entities/user.entity.js';
import { UserRole } from '../roles/entities/user-role.entity.js';

import { LearningModulesController } from './controllers/learning-modules.controller.js';
import { LearningModulesService } from './services/learning-modules.service.js';
import { LessonsController } from './controllers/lessons.controller.js';
import { LessonsService } from './services/lessons.service.js';
import { LearningMaterialsController } from './controllers/learning-materials.controller.js';
import { LearningMaterialsService } from './services/learning-materials.service.js';
import { LearningMaterialStorageService } from './storage/learning-material-storage.service.js';
import { LessonVideosController } from './controllers/lesson-videos.controller.js';
import { LessonVideosService } from './services/lesson-videos.service.js';
import { VideoPlaybackService } from './services/video-playback.service.js';
import { R2VideoStorageService } from './storage/r2-video-storage.service.js';
import { StudentLmsAccessController } from './controllers/student-lms-access.controller.js';
import { StudentLmsAccessService } from './services/student-lms-access.service.js';
import { LmsAccessValidationService } from './services/lms-access-validation.service.js';
import { LearningProgressController } from './controllers/learning-progress.controller.js';
import { LearningProgressService } from './services/learning-progress.service.js';
import { LearningReportsController } from './controllers/learning-reports.controller.js';
import { LearningReportsService } from './services/learning-reports.service.js';

import { AssignmentsModule } from './assignments/assignments.module.js';
import { QuizzesModule } from './quizzes/quizzes.module.js';

import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { PermissionsModule } from '../permissions/permissions.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { LmsNotificationsModule } from './notifications/lms-notifications.module.js';
import { LmsAuthorizationModule } from './authorization/lms-authorization.module.js';
import { LmsAuthorizationService } from './authorization/lms-authorization.service.js';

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
      LessonVideo,
      Assignment,
      BatchAssignmentSetting,
      AssignmentSubmission,
      AssignmentSubmissionFile,
      AssignmentAttachment,
      Quiz,
      BatchQuizSetting,
      QuizQuestion,
      QuizQuestionOption,
      QuizAttempt,
      QuizAnswer,
      QuizQuestionMap,
      QuizAttemptQuestion,
      QuizAttemptSelectedOption,
      BatchTrainer,
      Course,
      Batch,
      Enrollment,
      Student,
      User,
      // UserRole is required so PermissionsGuard (which needs
      // UserRoleRepository) can resolve its dependencies in this module.
      UserRole,
    ]),
    AssignmentsModule,
    QuizzesModule,
    forwardRef(() => AuditLogsModule),
    forwardRef(() => PermissionsModule),
    NotificationsModule,
    LmsNotificationsModule,
    LmsAuthorizationModule,
  ],
  controllers: [
    LearningModulesController,
    LessonsController,
    LearningMaterialsController,
    LessonVideosController,
    StudentLmsAccessController,
    LearningProgressController,
    LearningReportsController,
  ],
  providers: [
    LearningModulesService,
    LessonsService,
    LearningMaterialsService,
    LearningMaterialStorageService,
    LessonVideosService,
    VideoPlaybackService,
    R2VideoStorageService,
    StudentLmsAccessService,
    LmsAccessValidationService,
    LearningProgressService,
    LearningReportsService,
    LmsAuthorizationService,
  ],
  exports: [
    TypeOrmModule,
    LearningModulesService,
    LessonsService,
    LearningMaterialsService,
    LessonVideosService,
    VideoPlaybackService,
    StudentLmsAccessService,
    LmsAccessValidationService,
    LearningProgressService,
    LearningReportsService,
    LmsAuthorizationService,
  ],
})
export class LmsModule {}
