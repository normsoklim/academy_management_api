import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  DataSource,
  EntityManager,
  In,
  QueryFailedError,
  Repository,
} from 'typeorm';
import { randomInt } from 'crypto';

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
import { Course } from '../../courses/entities/course.entity.js';
import { LearningModule } from '../entities/learning-module.entity.js';
import { Lesson } from '../entities/lesson.entity.js';
import { StudentLmsAccessStatus } from '../enums/student-lms-access-status.enum.js';
import { QuizStatus } from '../enums/quiz-status.enum.js';
import { QuizQuestionType } from '../enums/quiz-question-type.enum.js';
import { QuizAttemptStatus } from '../enums/quiz-attempt-status.enum.js';
import { QuizGradingStatus } from '../common/enums/quiz-grading-status.enum.js';
import { AuditLogsService } from '../../audit-logs/audit-logs.service.js';
import { NotificationService } from '../../notifications/services/notification.service.js';
import { LmsAccessValidationService } from '../services/lms-access-validation.service.js';
import { LmsAuthorizationService } from '../authorization/lms-authorization.service.js';
import { DataScope } from '../../permissions/enums/data-scope.enum.js';
import {
  NotificationCategory,
  NotificationChannel,
  NotificationPriority,
} from '../../notifications/common/enums/notification.enums.js';
import type { AuditRequestInfo } from '../../../common/request-info.js';
import { SaveQuizAnswerDto } from './dto/save-quiz-answer.dto.js';
import { GradeEssayAnswerDto } from './dto/grade-essay-answer.dto.js';
import { QueryQuizAttemptsDto } from './dto/query-quiz-attempts.dto.js';
import { CreateQuizDto } from './dto/create-quiz.dto.js';
import { UpdateQuizDto } from './dto/update-quiz.dto.js';
import { CreateQuestionDto } from './dto/create-question.dto.js';
import { UpdateQuestionDto } from './dto/update-question.dto.js';
import { AddQuestionsToQuizDto } from './dto/add-questions-to-quiz.dto.js';
import { QuizAnalyticsCacheService } from './analytics/quiz-analytics-cache.service.js';

const AUDIT_ENTITY_TYPE = 'QUIZ';
const EXPIRY_JOB_BATCH_SIZE = 100;

function secureShuffle<T>(array: T[]): T[] {
  const result = [...array];
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function toNumber(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

interface QuestionOptionInput {
  optionText: string;
  isCorrect?: boolean;
  displayOrder?: number;
}

interface ObjectiveGradingOutcome {
  attempt: QuizAttempt;
  quiz: Quiz | null;
  needsManualGrading: boolean;
  anyGradeChanged: boolean;
}

@Injectable()
export class QuizzesService {
  private readonly logger = new Logger(QuizzesService.name);

  constructor(
    @InjectRepository(Quiz)
    private readonly quizRepository: Repository<Quiz>,
    @InjectRepository(QuizQuestion)
    private readonly questionRepository: Repository<QuizQuestion>,
    @InjectRepository(QuizQuestionOption)
    private readonly optionRepository: Repository<QuizQuestionOption>,
    @InjectRepository(QuizQuestionMap)
    private readonly questionMapRepository: Repository<QuizQuestionMap>,
    @InjectRepository(QuizAttempt)
    private readonly attemptRepository: Repository<QuizAttempt>,
    @InjectRepository(QuizAttemptQuestion)
    private readonly attemptQuestionRepository: Repository<QuizAttemptQuestion>,
    @InjectRepository(QuizAnswer)
    private readonly answerRepository: Repository<QuizAnswer>,
    @InjectRepository(QuizAttemptSelectedOption)
    private readonly selectedOptionRepository: Repository<QuizAttemptSelectedOption>,
    @InjectRepository(QuizAnswerGradeHistory)
    private readonly gradeHistoryRepository: Repository<QuizAnswerGradeHistory>,
    @InjectRepository(StudentLmsAccess)
    private readonly studentLmsAccessRepository: Repository<StudentLmsAccess>,
    @InjectRepository(Student)
    private readonly studentRepository: Repository<Student>,
    private readonly dataSource: DataSource,
    private readonly auditLogsService: AuditLogsService,
    private readonly notificationService: NotificationService,
    private readonly lmsAccessValidationService: LmsAccessValidationService,
    private readonly lmsAuthorizationService: LmsAuthorizationService,
    private readonly analyticsCache: QuizAnalyticsCacheService,
  ) {}

  // ---------------------------------------------------------------------------
  // Quiz administration
  // ---------------------------------------------------------------------------

  async findAll(userId: string) {
    const scope = await this.lmsAuthorizationService.getLmsScope(
      userId,
      'quiz.read',
    );

    if (!scope) {
      throw new ForbiddenException('You do not have access to quizzes');
    }

    const qb = this.quizRepository
      .createQueryBuilder('quiz')
      .innerJoin('quiz.course', 'course')
      .orderBy('quiz.createdAt', 'DESC');

    if (scope === DataScope.OWN) {
      qb.where('course.createdBy = :userId', { userId });
    } else if (scope === DataScope.ASSIGNED) {
      qb.where(
        `(
          quiz.createdBy = :userId OR EXISTS (
            SELECT 1
            FROM batch_trainers bt
            INNER JOIN batches b ON b.id = bt.batch_id
            INNER JOIN trainers t ON t.id = bt.trainer_id
            WHERE b.course_id = quiz.course_id AND t.user_id = :userId
          )
        )`,
        { userId },
      );
    }

    const quizzes = await qb.getMany();

    return quizzes.map((quiz) => this.toQuizResponse(quiz));
  }

  async findOne(id: string, userId: string) {
    const quiz = await this.quizRepository.findOne({ where: { id } });

    if (!quiz) {
      throw new NotFoundException('Quiz not found');
    }

    const canManage = await this.lmsAuthorizationService.canManageCourse(
      userId,
      quiz.courseId,
    );

    if (canManage) {
      return this.toQuizResponse(quiz);
    }

    // Student-facing path: only published quizzes they have active LMS access to.
    const student = await this.studentRepository.findOne({
      where: { userId },
    });

    if (!student) {
      throw new ForbiddenException('You do not have access to this quiz');
    }

    const access = await this.lmsAccessValidationService.validateStudentCourseAccess(
      student.id,
      quiz.courseId,
    );

    if (!access) {
      throw new ForbiddenException('You do not have access to this quiz');
    }

    if (quiz.status !== QuizStatus.PUBLISHED) {
      throw new BadRequestException('This quiz is not available');
    }

    const now = new Date();

    if (
      (quiz.startAt && now < quiz.startAt) ||
      (quiz.endAt && now >= quiz.endAt)
    ) {
      throw new BadRequestException('This quiz is not available');
    }

    return {
      id: quiz.id,
      courseId: quiz.courseId,
      moduleId: quiz.moduleId,
      lessonId: quiz.lessonId,
      title: quiz.title,
      description: quiz.description,
      durationMinutes: quiz.durationMinutes,
      totalMarks: quiz.totalMarks,
      passMarks: quiz.passMarks,
      maxAttempts: quiz.maxAttempts,
      shuffleQuestions: quiz.shuffleQuestions,
      showResults: quiz.showResults,
      status: quiz.status,
      startAt: quiz.startAt,
      endAt: quiz.endAt,
    };
  }

  private toQuizResponse(quiz: Quiz) {
    return {
      id: quiz.id,
      courseId: quiz.courseId,
      moduleId: quiz.moduleId,
      lessonId: quiz.lessonId,
      title: quiz.title,
      description: quiz.description,
      durationMinutes: quiz.durationMinutes,
      totalMarks: quiz.totalMarks,
      passMarks: quiz.passMarks,
      maxAttempts: quiz.maxAttempts,
      shuffleQuestions: quiz.shuffleQuestions,
      showCorrectAnswers: quiz.showCorrectAnswers,
      showResults: quiz.showResults,
      showFeedback: quiz.showFeedback,
      status: quiz.status,
      startAt: quiz.startAt,
      endAt: quiz.endAt,
      publishedAt: quiz.publishedAt,
      createdBy: quiz.createdBy,
      createdAt: quiz.createdAt,
      updatedAt: quiz.updatedAt,
    };
  }

  private async assertQuizExists(
    manager: EntityManager,
    courseId: string,
  ): Promise<Course> {
    const course = await manager.findOne(Course, {
      where: { id: courseId },
    });

    if (!course) {
      throw new NotFoundException('Course not found');
    }

    return course;
  }

  private validateQuizMarksAndDates(input: {
    totalMarks: number;
    passMarks: number;
    maxAttempts: number;
    startAt?: Date | null;
    endAt?: Date | null;
  }): void {
    if (!Number.isFinite(input.totalMarks) || input.totalMarks <= 0) {
      throw new BadRequestException('Total marks must be greater than zero');
    }

    if (
      !Number.isFinite(input.passMarks) ||
      input.passMarks < 0 ||
      input.passMarks > input.totalMarks
    ) {
      throw new BadRequestException(
        'Passing marks must be between 0 and total marks',
      );
    }

    if (!Number.isInteger(input.maxAttempts) || input.maxAttempts < 1) {
      throw new BadRequestException('Maximum attempts must be at least 1');
    }

    if (input.startAt && input.endAt && input.endAt <= input.startAt) {
      throw new BadRequestException(
        'Quiz end date must be later than its start date',
      );
    }
  }

  async createQuiz(
    dto: CreateQuizDto,
    trainerId: string,
    requestInfo?: AuditRequestInfo,
  ) {
    await this.lmsAuthorizationService.requireCourseAccess(
      trainerId,
      dto.courseId,
    );

    const startAt = dto.startAt ? new Date(dto.startAt) : null;
    const endAt = dto.endAt ? new Date(dto.endAt) : null;

    if (startAt && Number.isNaN(startAt.getTime())) {
      throw new BadRequestException('Invalid start date');
    }

    if (endAt && Number.isNaN(endAt.getTime())) {
      throw new BadRequestException('Invalid end date');
    }

    const maxAttempts = dto.maxAttempts ?? 1;

    this.validateQuizMarksAndDates({
      totalMarks: dto.totalMarks,
      passMarks: dto.passingMarks,
      maxAttempts,
      startAt,
      endAt,
    });

    return this.dataSource.transaction(async (manager) => {
      await this.assertQuizExists(manager, dto.courseId);

      if (dto.moduleId) {
        const learningModule = await manager.findOne(LearningModule, {
          where: { id: dto.moduleId },
        });

        if (!learningModule || learningModule.courseId !== dto.courseId) {
          throw new BadRequestException(
            'Module does not belong to the selected course',
          );
        }
      }

      if (dto.lessonId) {
        const lesson = await manager.findOne(Lesson, {
          where: { id: dto.lessonId },
        });

        if (!lesson) {
          throw new BadRequestException('Lesson not found');
        }
      }

      const quiz = manager.create(Quiz, {
        courseId: dto.courseId,
        moduleId: dto.moduleId ?? null,
        lessonId: dto.lessonId ?? null,
        createdBy: trainerId,
        title: dto.title,
        description: dto.description ?? null,
        durationMinutes: dto.duration ?? null,
        totalMarks: dto.totalMarks.toFixed(2),
        passMarks: dto.passingMarks.toFixed(2),
        maxAttempts,
        shuffleQuestions: dto.randomizeQuestions ?? false,
        showCorrectAnswers: dto.showCorrectAnswers ?? false,
        showResults: dto.showResults ?? false,
        showFeedback: dto.showFeedback ?? true,
        status: QuizStatus.DRAFT,
        startAt,
        endAt,
      });

      const savedQuiz = await manager.save(Quiz, quiz);

      await this.auditLogsService.record(
        {
          actorUserId: trainerId,
          action: 'QUIZ_CREATED',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: savedQuiz.id,
          description: 'Quiz created.',
          newValues: {
            courseId: savedQuiz.courseId,
            title: savedQuiz.title,
            status: savedQuiz.status,
            totalMarks: savedQuiz.totalMarks,
          },
          metadata: { quizId: savedQuiz.id, courseId: savedQuiz.courseId },
          requestId: requestInfo?.requestId ?? null,
          ipAddress: requestInfo?.ipAddress ?? null,
          userAgent: requestInfo?.userAgent ?? null,
        },
        manager,
      );

      return this.toQuizResponse(savedQuiz);
    });
  }

  async updateQuiz(
    quizId: string,
    trainerId: string,
    dto: UpdateQuizDto,
    requestInfo?: AuditRequestInfo,
  ) {
    return this.dataSource.transaction(async (manager) => {
      const quiz = await manager.findOne(Quiz, {
        where: { id: quizId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!quiz) {
        throw new NotFoundException('Quiz not found');
      }

      await this.lmsAuthorizationService.requireCourseAccess(
        trainerId,
        quiz.courseId,
      );

      if (quiz.status !== QuizStatus.DRAFT) {
        throw new BadRequestException('Only draft quizzes can be updated');
      }

      if (dto.courseId !== undefined && dto.courseId !== quiz.courseId) {
        await this.lmsAuthorizationService.requireCourseAccess(
          trainerId,
          dto.courseId,
        );
        await this.assertQuizExists(manager, dto.courseId);
        quiz.courseId = dto.courseId;
      }

      if (dto.startAt !== undefined) {
        const startAt = dto.startAt ? new Date(dto.startAt) : null;
        if (startAt && Number.isNaN(startAt.getTime())) {
          throw new BadRequestException('Invalid start date');
        }
        quiz.startAt = startAt;
      }

      if (dto.endAt !== undefined) {
        const endAt = dto.endAt ? new Date(dto.endAt) : null;
        if (endAt && Number.isNaN(endAt.getTime())) {
          throw new BadRequestException('Invalid end date');
        }
        quiz.endAt = endAt;
      }

      const nextTotalMarks =
        dto.totalMarks !== undefined
          ? dto.totalMarks
          : toNumber(quiz.totalMarks);
      const nextPassMarks =
        dto.passingMarks !== undefined
          ? dto.passingMarks
          : toNumber(quiz.passMarks);
      const nextMaxAttempts = dto.maxAttempts ?? quiz.maxAttempts;

      this.validateQuizMarksAndDates({
        totalMarks: nextTotalMarks,
        passMarks: nextPassMarks,
        maxAttempts: nextMaxAttempts,
        startAt: quiz.startAt,
        endAt: quiz.endAt,
      });

      const oldValues = {
        courseId: quiz.courseId,
        title: quiz.title,
        durationMinutes: quiz.durationMinutes,
        totalMarks: quiz.totalMarks,
        passMarks: quiz.passMarks,
        maxAttempts: quiz.maxAttempts,
      };

      if (dto.courseId !== undefined) quiz.courseId = dto.courseId;
      if (dto.moduleId !== undefined) quiz.moduleId = dto.moduleId ?? null;
      if (dto.lessonId !== undefined) quiz.lessonId = dto.lessonId ?? null;
      if (dto.title !== undefined) quiz.title = dto.title;
      if (dto.description !== undefined) quiz.description = dto.description;
      if (dto.duration !== undefined) quiz.durationMinutes = dto.duration;
      if (dto.totalMarks !== undefined)
        quiz.totalMarks = dto.totalMarks.toFixed(2);
      if (dto.passingMarks !== undefined)
        quiz.passMarks = dto.passingMarks.toFixed(2);
      if (dto.maxAttempts !== undefined) quiz.maxAttempts = dto.maxAttempts;
      if (dto.randomizeQuestions !== undefined)
        quiz.shuffleQuestions = dto.randomizeQuestions;
      if (dto.showResults !== undefined) quiz.showResults = dto.showResults;
      if (dto.showCorrectAnswers !== undefined)
        quiz.showCorrectAnswers = dto.showCorrectAnswers;
      if (dto.showFeedback !== undefined) quiz.showFeedback = dto.showFeedback;

      const saved = await manager.save(Quiz, quiz);

      await this.auditLogsService.record(
        {
          actorUserId: trainerId,
          action: 'QUIZ_UPDATED',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: saved.id,
          description: 'Quiz updated.',
          oldValues,
          newValues: {
            courseId: saved.courseId,
            title: saved.title,
            durationMinutes: saved.durationMinutes,
            totalMarks: saved.totalMarks,
            passMarks: saved.passMarks,
            maxAttempts: saved.maxAttempts,
          },
          metadata: { quizId: saved.id, courseId: saved.courseId },
          requestId: requestInfo?.requestId ?? null,
          ipAddress: requestInfo?.ipAddress ?? null,
          userAgent: requestInfo?.userAgent ?? null,
        },
        manager,
      );

      return this.toQuizResponse(saved);
    });
  }

  async publishQuiz(
    quizId: string,
    trainerId: string,
    publicationNote?: string,
    requestInfo?: AuditRequestInfo,
  ) {
    const result = await this.dataSource.transaction(async (manager) => {
      const quiz = await manager.findOne(Quiz, {
        where: { id: quizId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!quiz) {
        throw new NotFoundException('Quiz not found');
      }

      await this.lmsAuthorizationService.requireCourseAccess(
        trainerId,
        quiz.courseId,
      );

      if (quiz.status !== QuizStatus.DRAFT) {
        throw new BadRequestException(
          'Only draft quizzes can be published',
        );
      }

      await this.validateQuizBeforePublishing(manager, quiz);

      const oldValues = {
        status: quiz.status,
        publishedAt: quiz.publishedAt,
      };

      quiz.status = QuizStatus.PUBLISHED;
      quiz.publishedAt = new Date();

      const savedQuiz = await manager.save(Quiz, quiz);

      await this.auditLogsService.record(
        {
          actorUserId: trainerId,
          action: 'QUIZ_PUBLISHED',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: savedQuiz.id,
          description: publicationNote
            ? `Quiz published. ${publicationNote}`
            : 'Quiz published.',
          oldValues,
          newValues: {
            status: savedQuiz.status,
            publishedAt: savedQuiz.publishedAt,
          },
          metadata: {
            courseId: savedQuiz.courseId,
            publicationNote: publicationNote ?? null,
          },
          requestId: requestInfo?.requestId ?? null,
          ipAddress: requestInfo?.ipAddress ?? null,
          userAgent: requestInfo?.userAgent ?? null,
        },
        manager,
      );

      return { response: this.toQuizResponse(savedQuiz), quiz: savedQuiz };
    });

    await this.invalidateAnalytics(quizId, result.quiz.courseId);
    await this.notifyQuizPublished(result.quiz);

    return result.response;
  }

  async closeQuiz(
    quizId: string,
    trainerId: string,
    requestInfo?: AuditRequestInfo,
  ) {
    const result = await this.dataSource.transaction(async (manager) => {
      const quiz = await manager.findOne(Quiz, {
        where: { id: quizId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!quiz) {
        throw new NotFoundException('Quiz not found');
      }

      await this.lmsAuthorizationService.requireCourseAccess(
        trainerId,
        quiz.courseId,
      );

      if (quiz.status !== QuizStatus.PUBLISHED) {
        throw new BadRequestException(
          'Only published quizzes can be closed',
        );
      }

      const oldValues = { status: quiz.status };
      quiz.status = QuizStatus.ARCHIVED;

      const savedQuiz = await manager.save(Quiz, quiz);

      await this.auditLogsService.record(
        {
          actorUserId: trainerId,
          action: 'QUIZ_CLOSED',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: savedQuiz.id,
          description: 'Quiz closed.',
          oldValues,
          newValues: { status: savedQuiz.status },
          metadata: { courseId: savedQuiz.courseId },
          requestId: requestInfo?.requestId ?? null,
          ipAddress: requestInfo?.ipAddress ?? null,
          userAgent: requestInfo?.userAgent ?? null,
        },
        manager,
      );

      return { quiz: savedQuiz, response: this.toQuizResponse(savedQuiz) };
    });

    await this.invalidateAnalytics(quizId, result.quiz.courseId);
    return result.response;
  }

  private async validateQuizBeforePublishing(
    manager: EntityManager,
    quiz: Quiz,
  ) {
    const questions = await manager.find(QuizQuestionMap, {
      where: { quizId: quiz.id },
      relations: { question: { options: true } },
    });

    if (questions.length === 0) {
      throw new BadRequestException(
        'A quiz must contain at least one question',
      );
    }

    let calculatedTotal = 0;

    for (const mapping of questions) {
      const question = mapping.question;

      if (!question) {
        throw new BadRequestException(
          'Quiz contains an inactive or unavailable question',
        );
      }

      const marks =
        mapping.marksOverride !== null && mapping.marksOverride !== undefined
          ? Number(mapping.marksOverride)
          : Number(question.marks);

      if (!Number.isFinite(marks) || marks <= 0) {
        throw new BadRequestException(
          'Every question must have valid marks',
        );
      }

      calculatedTotal += marks;

      this.validateQuestionConfiguration(
        question.questionType,
        question.options ?? [],
      );

      if (
        question.questionType === QuizQuestionType.SHORT_ANSWER &&
        (question.acceptedAnswers ?? []).length === 0
      ) {
        // Manually graded short-answer questions are valid.
        continue;
      }
    }

    if (Math.abs(calculatedTotal - Number(quiz.totalMarks)) > 0.001) {
      throw new BadRequestException(
        'The sum of question marks must match the quiz total marks',
      );
    }

    if (
      Number(quiz.passMarks) < 0 ||
      Number(quiz.passMarks) > Number(quiz.totalMarks)
    ) {
      throw new BadRequestException('Invalid passing marks');
    }

    if (!Number.isInteger(quiz.maxAttempts) || quiz.maxAttempts < 1) {
      throw new BadRequestException('Maximum attempts must be at least 1');
    }

    if (quiz.durationMinutes !== null && quiz.durationMinutes <= 0) {
      throw new BadRequestException('Quiz duration must be greater than zero');
    }

    if (quiz.startAt && quiz.endAt && quiz.endAt <= quiz.startAt) {
      throw new BadRequestException(
        'Quiz end date must be later than its start date',
      );
    }
  }

  private validateQuestionConfiguration(
    questionType: QuizQuestionType,
    options: Array<{ isCorrect?: boolean }>,
  ) {
    switch (questionType) {
      case QuizQuestionType.SINGLE_CHOICE: {
        const correctCount = options.filter((option) => option.isCorrect).length;
        if (options.length < 2 || correctCount !== 1) {
          throw new BadRequestException(
            'Single-choice questions need at least two options and exactly one correct answer',
          );
        }
        break;
      }

      case QuizQuestionType.MULTIPLE_CHOICE: {
        const correctCount = options.filter((option) => option.isCorrect).length;
        if (options.length < 2 || correctCount < 1) {
          throw new BadRequestException(
            'Multiple-choice questions need at least two options and one correct answer',
          );
        }
        break;
      }

      case QuizQuestionType.TRUE_FALSE: {
        const correctCount = options.filter((option) => option.isCorrect).length;
        if (options.length !== 2 || correctCount !== 1) {
          throw new BadRequestException(
            'True/False questions need two options and exactly one correct answer',
          );
        }
        break;
      }

      case QuizQuestionType.SHORT_ANSWER:
      case QuizQuestionType.ESSAY: {
        if (options.length > 0) {
          throw new BadRequestException(
            'Text-based questions should not contain multiple-choice options',
          );
        }
        break;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Question bank
  // ---------------------------------------------------------------------------

  private normalizeQuestionOptions(
    questionType: QuizQuestionType,
    options: QuestionOptionInput[] | undefined,
  ): Array<{ optionText: string; isCorrect: boolean; displayOrder: number }> {
    const inputs = (options ?? []).map((option, index) => ({
      optionText: (option.optionText ?? '').trim(),
      isCorrect: option.isCorrect === true,
      displayOrder: index + 1,
    }));

    if (inputs.some((option) => option.optionText.length === 0)) {
      throw new BadRequestException('Option text must not be empty');
    }

    const normalizedTexts = inputs.map((option) =>
      option.optionText.toLowerCase(),
    );
    if (new Set(normalizedTexts).size !== normalizedTexts.length) {
      throw new BadRequestException('Duplicate option text is not allowed');
    }

    this.validateQuestionConfiguration(questionType, inputs);
    return inputs;
  }

  private normalizeAcceptedAnswers(
    questionType: QuizQuestionType,
    acceptedAnswers: string[] | undefined,
  ): string[] | null {
    if (acceptedAnswers === undefined || acceptedAnswers === null) {
      return null;
    }

    const cleaned = acceptedAnswers
      .map((answer) => (answer ?? '').trim())
      .filter((answer) => answer.length > 0);

    if (questionType !== QuizQuestionType.SHORT_ANSWER) {
      if (cleaned.length > 0) {
        throw new BadRequestException(
          'Accepted answers are only supported for short-answer questions',
        );
      }
      return null;
    }

    return cleaned.length > 0 ? cleaned : null;
  }

  private async assertQuizDraftForQuestionChanges(
    manager: EntityManager,
    quizId: string,
    userId: string,
  ): Promise<Quiz> {
    const quiz = await manager.findOne(Quiz, {
      where: { id: quizId },
    });

    if (!quiz) {
      throw new NotFoundException('Quiz not found');
    }

    await this.lmsAuthorizationService.requireCourseAccess(
      userId,
      quiz.courseId,
    );

    if (quiz.status !== QuizStatus.DRAFT) {
      throw new BadRequestException(
        'Only draft quizzes can modify their questions',
      );
    }

    return quiz;
  }

  private async assertQuestionNotUsedByPublishedQuiz(
    manager: EntityManager,
    questionId: string,
    excludeQuizId?: string,
  ): Promise<void> {
    const maps = await manager.find(QuizQuestionMap, {
      where: { questionId },
      relations: { quiz: true },
    });

    const publishedUsage = maps.find(
      (map) =>
        map.quiz &&
        map.quiz.id !== excludeQuizId &&
        map.quiz.status !== QuizStatus.DRAFT,
    );

    if (publishedUsage) {
      throw new BadRequestException(
        'This question is used by a published or archived quiz and cannot be changed',
      );
    }
  }

  private toQuestionResponse(question: QuizQuestion) {
    return {
      id: question.id,
      quizId: question.quizId,
      questionText: question.questionText,
      questionType: question.questionType,
      marks: question.marks,
      displayOrder: question.displayOrder,
      explanation: question.explanation,
      acceptedAnswers: question.acceptedAnswers,
      caseSensitive: question.caseSensitive,
      options: (question.options ?? [])
        .slice()
        .sort((a, b) => a.displayOrder - b.displayOrder)
        .map((option) => ({
          id: option.id,
          optionText: option.optionText,
          isCorrect: option.isCorrect,
          displayOrder: option.displayOrder,
        })),
      createdAt: question.createdAt,
      updatedAt: question.updatedAt,
    };
  }

  async listQuestions(quizId: string, userId: string) {
    const quiz = await this.quizRepository.findOne({ where: { id: quizId } });

    if (!quiz) {
      throw new NotFoundException('Quiz not found');
    }

    await this.lmsAuthorizationService.requireCourseAccess(
      userId,
      quiz.courseId,
    );

    const questions = await this.questionRepository.find({
      where: { quizId },
      relations: { options: true },
      order: { displayOrder: 'ASC', createdAt: 'ASC' },
    });

    return questions.map((question) => this.toQuestionResponse(question));
  }

  async createQuestion(
    quizId: string,
    dto: CreateQuestionDto,
    userId: string,
    requestInfo?: AuditRequestInfo,
  ) {
    const normalizedOptions = this.normalizeQuestionOptions(
      dto.questionType,
      dto.options,
    );
    const acceptedAnswers = this.normalizeAcceptedAnswers(
      dto.questionType,
      dto.acceptedAnswers,
    );

    const result = await this.dataSource.transaction(async (manager) => {
      const quiz = await this.assertQuizDraftForQuestionChanges(
        manager,
        quizId,
        userId,
      );

      const existingCount = await manager.count(QuizQuestion, {
        where: { quizId },
      });

      const question = manager.create(QuizQuestion, {
        quizId,
        questionText: dto.questionText.trim(),
        questionType: dto.questionType,
        marks: dto.marks.toFixed(2),
        displayOrder: existingCount + 1,
        explanation: dto.explanation ?? null,
        acceptedAnswers,
        caseSensitive: dto.caseSensitive ?? false,
      });

      const savedQuestion = await manager.save(QuizQuestion, question);

      if (normalizedOptions.length > 0) {
        const optionEntities = normalizedOptions.map((option) =>
          manager.create(QuizQuestionOption, {
            questionId: savedQuestion.id,
            optionText: option.optionText,
            isCorrect: option.isCorrect,
            displayOrder: option.displayOrder,
          }),
        );
        await manager.save(QuizQuestionOption, optionEntities);
      }

      await this.auditLogsService.record(
        {
          actorUserId: userId,
          action: 'QUIZ_QUESTION_CREATED',
          entityType: 'QUIZ_QUESTION',
          entityId: savedQuestion.id,
          description: 'Quiz question created.',
          newValues: {
            quizId,
            questionType: savedQuestion.questionType,
            marks: savedQuestion.marks,
          },
          metadata: { quizId, questionId: savedQuestion.id },
          requestId: requestInfo?.requestId ?? null,
          ipAddress: requestInfo?.ipAddress ?? null,
          userAgent: requestInfo?.userAgent ?? null,
        },
        manager,
      );

      // Cache invalidation only matters once the quiz has attempts; harmless.
      await this.invalidateAnalyticsInTransaction(manager, quiz.id, quiz.courseId);

      return savedQuestion.id;
    });

    await this.invalidateAnalytics(quizId);
    const question = await this.questionRepository.findOne({
      where: { id: result },
      relations: { options: true },
    });

    if (!question) {
      throw new NotFoundException('Question not found');
    }

    return this.toQuestionResponse(question);
  }

  async updateQuestion(
    quizId: string,
    questionId: string,
    dto: UpdateQuestionDto,
    userId: string,
    requestInfo?: AuditRequestInfo,
  ) {
    const result = await this.dataSource.transaction(async (manager) => {
      const quiz = await this.assertQuizDraftForQuestionChanges(
        manager,
        quizId,
        userId,
      );

      const question = await manager.findOne(QuizQuestion, {
        where: { id: questionId, quizId },
        relations: { options: true },
        lock: { mode: 'pessimistic_write' },
      });

      if (!question) {
        throw new NotFoundException('Question not found');
      }

      await this.assertQuestionNotUsedByPublishedQuiz(
        manager,
        questionId,
        quizId,
      );

      const nextType = dto.questionType ?? question.questionType;
      const nextOptionsInput =
        dto.options !== undefined
          ? dto.options
          : (question.options ?? []).map((option) => ({
              optionText: option.optionText,
              isCorrect: option.isCorrect,
              displayOrder: option.displayOrder,
            }));

      const normalizedOptions = this.normalizeQuestionOptions(
        nextType,
        nextOptionsInput,
      );

      const nextAcceptedInput =
        dto.acceptedAnswers !== undefined
          ? dto.acceptedAnswers
          : question.acceptedAnswers ?? undefined;
      const acceptedAnswers = this.normalizeAcceptedAnswers(
        nextType,
        nextAcceptedInput,
      );

      const oldValues = {
        questionText: question.questionText,
        questionType: question.questionType,
        marks: question.marks,
        acceptedAnswers: question.acceptedAnswers,
        caseSensitive: question.caseSensitive,
      };

      if (dto.questionText !== undefined)
        question.questionText = dto.questionText.trim();
      if (dto.questionType !== undefined)
        question.questionType = dto.questionType;
      if (dto.marks !== undefined) question.marks = dto.marks.toFixed(2);
      if (dto.explanation !== undefined)
        question.explanation = dto.explanation ?? null;
      question.acceptedAnswers = acceptedAnswers;
      if (dto.caseSensitive !== undefined)
        question.caseSensitive = dto.caseSensitive;

      await manager.save(QuizQuestion, question);

      if (dto.options !== undefined || dto.questionType !== undefined) {
        await manager.delete(QuizQuestionOption, { questionId });
        if (normalizedOptions.length > 0) {
          await manager.save(
            QuizQuestionOption,
            normalizedOptions.map((option) =>
              manager.create(QuizQuestionOption, {
                questionId,
                optionText: option.optionText,
                isCorrect: option.isCorrect,
                displayOrder: option.displayOrder,
              }),
            ),
          );
        }
      }

      await this.auditLogsService.record(
        {
          actorUserId: userId,
          action: 'QUIZ_QUESTION_UPDATED',
          entityType: 'QUIZ_QUESTION',
          entityId: questionId,
          description: 'Quiz question updated.',
          oldValues,
          newValues: {
            questionText: question.questionText,
            questionType: question.questionType,
            marks: question.marks,
            acceptedAnswers: question.acceptedAnswers,
            caseSensitive: question.caseSensitive,
          },
          metadata: { quizId, questionId },
          requestId: requestInfo?.requestId ?? null,
          ipAddress: requestInfo?.ipAddress ?? null,
          userAgent: requestInfo?.userAgent ?? null,
        },
        manager,
      );

      await this.invalidateAnalyticsInTransaction(manager, quiz.id, quiz.courseId);
      return questionId;
    });

    await this.invalidateAnalytics(quizId);
    const question = await this.questionRepository.findOne({
      where: { id: result },
      relations: { options: true },
    });
    if (!question) {
      throw new NotFoundException('Question not found');
    }
    return this.toQuestionResponse(question);
  }

  async deleteQuestion(
    quizId: string,
    questionId: string,
    userId: string,
    requestInfo?: AuditRequestInfo,
  ) {
    await this.dataSource.transaction(async (manager) => {
      const quiz = await this.assertQuizDraftForQuestionChanges(
        manager,
        quizId,
        userId,
      );

      const question = await manager.findOne(QuizQuestion, {
        where: { id: questionId, quizId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!question) {
        throw new NotFoundException('Question not found');
      }

      await this.assertQuestionNotUsedByPublishedQuiz(
        manager,
        questionId,
        quizId,
      );

      const usedOutsideQuiz = await manager.count(QuizQuestionMap, {
        where: { questionId },
      });
      if (usedOutsideQuiz > 0) {
        throw new BadRequestException(
          'Question is mapped to another quiz and cannot be deleted',
        );
      }

      const answered = await manager.count(QuizAnswer, {
        where: { questionId },
      });
      if (answered > 0) {
        throw new BadRequestException(
          'Question has historical attempt answers and cannot be deleted',
        );
      }

      const snapshotted = await manager.count(QuizAttemptQuestion, {
        where: { questionId },
      });
      if (snapshotted > 0) {
        throw new BadRequestException(
          'Question has historical attempt snapshots and cannot be deleted',
        );
      }

      await manager.delete(QuizQuestionMap, { quizId, questionId });
      await manager.delete(QuizQuestionOption, { questionId });
      await manager.delete(QuizQuestion, { id: questionId });

      await this.auditLogsService.record(
        {
          actorUserId: userId,
          action: 'QUIZ_QUESTION_DELETED',
          entityType: 'QUIZ_QUESTION',
          entityId: questionId,
          description: 'Quiz question deleted.',
          oldValues: {
            quizId,
            questionType: question.questionType,
            marks: question.marks,
          },
          metadata: { quizId, questionId },
          requestId: requestInfo?.requestId ?? null,
          ipAddress: requestInfo?.ipAddress ?? null,
          userAgent: requestInfo?.userAgent ?? null,
        },
        manager,
      );

      await this.invalidateAnalyticsInTransaction(manager, quiz.id, quiz.courseId);
    });

    await this.invalidateAnalytics(quizId);
    return { deleted: true, questionId };
  }

  async getQuizQuestions(quizId: string, userId: string) {
    const quiz = await this.quizRepository.findOne({ where: { id: quizId } });

    if (!quiz) {
      throw new NotFoundException('Quiz not found');
    }

    await this.lmsAuthorizationService.requireCourseAccess(
      userId,
      quiz.courseId,
    );

    const maps = await this.questionMapRepository.find({
      where: { quizId },
      relations: { question: { options: true } },
      order: { displayOrder: 'ASC' },
    });

    return maps.map((map) => ({
      id: map.id,
      quizId: map.quizId,
      questionId: map.questionId,
      marksOverride: map.marksOverride,
      displayOrder: map.displayOrder,
      effectiveMarks:
        map.marksOverride ?? map.question?.marks ?? null,
      question: map.question
        ? this.toQuestionResponse(map.question)
        : null,
    }));
  }

  async addQuestionsToQuiz(
    quizId: string,
    dto: AddQuestionsToQuizDto,
    trainerId: string,
    requestInfo?: AuditRequestInfo,
  ) {
    const items = dto.questions.map((item) => ({
      questionId: item.questionId,
      marksOverride: item.marksOverride,
    }));

    const questionIds = items.map((item) => item.questionId);
    if (new Set(questionIds).size !== questionIds.length) {
      throw new BadRequestException('Duplicate question IDs are not allowed');
    }

    const savedMaps = await this.dataSource.transaction(async (manager) => {
      const quiz = await this.assertQuizDraftForQuestionChanges(
        manager,
        quizId,
        trainerId,
      );

      const questions = await manager.find(QuizQuestion, {
        where: { id: In(questionIds) },
        relations: { options: true },
      });

      if (questions.length !== questionIds.length) {
        throw new BadRequestException(
          'One or more questions are invalid or unavailable',
        );
      }

      const existingMaps = await manager.find(QuizQuestionMap, {
        where: { quizId },
      });
      const existingQuestionIds = new Set(
        existingMaps.map((map) => map.questionId),
      );
      const duplicateIds = questionIds.filter((id) =>
        existingQuestionIds.has(id),
      );
      if (duplicateIds.length > 0) {
        throw new BadRequestException(
          `Questions already added to this quiz: ${duplicateIds.join(', ')}`,
        );
      }

      for (const item of items) {
        if (
          item.marksOverride !== undefined &&
          (!Number.isFinite(item.marksOverride) || item.marksOverride <= 0)
        ) {
          throw new BadRequestException(
            'Question marks override must be greater than zero',
          );
        }
      }

      let nextOrder =
        existingMaps.reduce(
          (max, map) => Math.max(max, map.displayOrder ?? 0),
          0,
        ) + 1;

      const maps: QuizQuestionMap[] = [];

      for (const item of items) {
        const map = manager.create(QuizQuestionMap, {
          quizId,
          questionId: item.questionId,
          marksOverride:
            item.marksOverride !== undefined
              ? item.marksOverride.toFixed(2)
              : null,
          displayOrder: nextOrder++,
        });
        maps.push(await manager.save(QuizQuestionMap, map));
      }

      await this.auditLogsService.record(
        {
          actorUserId: trainerId,
          action: 'QUIZ_QUESTIONS_ADDED',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: quizId,
          description: 'Questions added to quiz.',
          metadata: {
            quizId,
            questionIds,
          },
          requestId: requestInfo?.requestId ?? null,
          ipAddress: requestInfo?.ipAddress ?? null,
          userAgent: requestInfo?.userAgent ?? null,
        },
        manager,
      );

      await this.invalidateAnalyticsInTransaction(manager, quiz.id, quiz.courseId);
      return maps;
    });

    await this.invalidateAnalytics(quizId);
    return savedMaps;
  }

  async removeQuestionFromQuiz(
    quizId: string,
    questionId: string,
    trainerId: string,
    requestInfo?: AuditRequestInfo,
  ): Promise<void> {
    await this.dataSource.transaction(async (manager) => {
      const quiz = await this.assertQuizDraftForQuestionChanges(
        manager,
        quizId,
        trainerId,
      );

      await manager.delete(QuizQuestionMap, { quizId, questionId });

      await this.auditLogsService.record(
        {
          actorUserId: trainerId,
          action: 'QUIZ_QUESTION_REMOVED',
          entityType: AUDIT_ENTITY_TYPE,
          entityId: quizId,
          description: 'Question removed from quiz.',
          metadata: { quizId, questionId },
          requestId: requestInfo?.requestId ?? null,
          ipAddress: requestInfo?.ipAddress ?? null,
          userAgent: requestInfo?.userAgent ?? null,
        },
        manager,
      );

      await this.invalidateAnalyticsInTransaction(manager, quiz.id, quiz.courseId);
    });

    await this.invalidateAnalytics(quizId);
  }

  // ---------------------------------------------------------------------------
  // Student access / attempts
  // ---------------------------------------------------------------------------

  private async resolveStudentByUserId(
    manager: EntityManager,
    userId: string,
  ): Promise<Student> {
    const student = await manager.findOne(Student, {
      where: { userId },
    });

    if (!student) {
      throw new NotFoundException('Student profile not found');
    }

    return student;
  }

  private async resolveActiveAccess(
    studentId: string,
    courseId: string,
  ): Promise<StudentLmsAccess> {
    const access =
      await this.lmsAccessValidationService.validateStudentCourseAccess(
        studentId,
        courseId,
      );

    if (!access) {
      throw new BadRequestException('You are not enrolled in this course');
    }

    return access;
  }

  private async assertQuizAvailable(quiz: Quiz, now = new Date()): Promise<void> {
    if (quiz.status !== QuizStatus.PUBLISHED) {
      throw new BadRequestException('This quiz is not available');
    }

    if (quiz.startAt && now < quiz.startAt) {
      throw new BadRequestException('This quiz is not available yet');
    }

    if (quiz.endAt && now >= quiz.endAt) {
      throw new BadRequestException('The quiz deadline has passed');
    }
  }

  async checkQuizAvailability(quizId: string, userId: string) {
    const quiz = await this.quizRepository.findOne({ where: { id: quizId } });

    if (!quiz) {
      throw new NotFoundException('Quiz not found');
    }

    await this.assertQuizAvailable(quiz);

    const student = await this.studentRepository.findOne({
      where: { userId },
    });

    if (!student) {
      throw new ForbiddenException('Student profile not found');
    }

    await this.resolveActiveAccess(student.id, quiz.courseId);

    const attempts = await this.attemptRepository.find({
      where: { quizId, studentId: student.id },
    });

    const now = new Date();
    const hasActive =
      attempts.some(
        (attempt) =>
          attempt.status === QuizAttemptStatus.IN_PROGRESS &&
          (!attempt.expiresAt || attempt.expiresAt > now),
      );

    if (attempts.length >= quiz.maxAttempts && !hasActive) {
      throw new BadRequestException(
        'You have reached the maximum number of attempts',
      );
    }

    return {
      available: hasActive || attempts.length < quiz.maxAttempts,
      remainingAttempts: Math.max(quiz.maxAttempts - attempts.length, 0),
      hasActiveAttempt: hasActive,
      startAt: quiz.startAt,
      endAt: quiz.endAt,
      duration: quiz.durationMinutes,
    };
  }

  private buildQuestionSnapshotOptions(
    options: QuizQuestionOption[],
  ): Array<{ optionId: string; optionText: string; displayOrder: number }> {
    return options
      .slice()
      .sort((a, b) => a.displayOrder - b.displayOrder)
      .map((option) => ({
        optionId: option.id,
        optionText: option.optionText,
        displayOrder: option.displayOrder,
      }));
  }

  private sanitizeOptionsSnapshot(
    options: QuizAttemptQuestion['optionsSnapshot'],
  ): Array<{ optionId: string; optionText: string; displayOrder: number }> {
    return (options ?? [])
      .slice()
      .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
      .map((option) => ({
        optionId: option.optionId,
        optionText: option.optionText,
        displayOrder: option.displayOrder,
      }));
  }

  private resolveCorrectOptionIds(snapshot: QuizAttemptQuestion): string[] {
    if (Array.isArray(snapshot.correctOptionIdsSnapshot)) {
      return snapshot.correctOptionIdsSnapshot;
    }

    // Backwards compatibility for legacy snapshots created before the
    // protected column existed. Never returned to students.
    return (snapshot.optionsSnapshot ?? [])
      .filter((option) => option.isCorrect === true)
      .map((option) => option.optionId);
  }

  private isManualQuestion(snapshot: QuizAttemptQuestion): boolean {
    const type = snapshot.questionTypeSnapshot as QuizQuestionType;

    if (type === QuizQuestionType.ESSAY) {
      return true;
    }

    if (type === QuizQuestionType.SHORT_ANSWER) {
      return !(snapshot.acceptedAnswersSnapshot ?? []).length;
    }

    return false;
  }

  private resolveGradingMethod(snapshot: {
    questionType: QuizQuestionType;
    acceptedAnswers: string[] | null;
  }): 'AUTO_OBJECTIVE' | 'AUTO_TEXT' | 'MANUAL' {
    if (
      snapshot.questionType === QuizQuestionType.ESSAY ||
      snapshot.questionType === QuizQuestionType.SHORT_ANSWER
    ) {
      if (
        snapshot.questionType === QuizQuestionType.SHORT_ANSWER &&
        (snapshot.acceptedAnswers ?? []).length > 0
      ) {
        return 'AUTO_TEXT';
      }
      return 'MANUAL';
    }

    return 'AUTO_OBJECTIVE';
  }

  private async buildAttemptResponse(
    manager: EntityManager,
    attempt: QuizAttempt,
  ) {
    const snapshots = await manager.find(QuizAttemptQuestion, {
      where: { attemptId: attempt.id },
      order: { displayOrder: 'ASC' },
    });

    return {
      attemptId: attempt.id,
      quizId: attempt.quizId,
      attemptNumber: attempt.attemptNumber,
      status: attempt.status,
      startedAt: attempt.startedAt,
      expiresAt: attempt.expiresAt,
      questions: snapshots.map((snapshot) => ({
        questionId: snapshot.questionId,
        questionText: snapshot.questionTextSnapshot,
        questionType: snapshot.questionTypeSnapshot,
        marks: snapshot.marksSnapshot,
        displayOrder: snapshot.displayOrder,
        options: this.sanitizeOptionsSnapshot(snapshot.optionsSnapshot),
      })),
    };
  }

  async startAttempt(quizId: string, userId: string) {
    const student = await this.studentRepository.findOne({
      where: { userId },
    });

    if (!student) {
      throw new ForbiddenException('Student profile not found');
    }

    let quizForNotification: Quiz | null = null;
    let manualAttemptId: string | null = null;
    let invalidateCourseId: string | undefined;

    try {
      const response = await this.dataSource.transaction(async (manager) => {
        const quiz = await manager.findOne(Quiz, {
          where: { id: quizId },
        });

        if (!quiz) {
          throw new NotFoundException('Quiz not found');
        }

        const now = new Date();
        await this.assertQuizAvailable(quiz, now);

        const access = await this.resolveActiveAccess(
          student.id,
          quiz.courseId,
        );

        // Serialize concurrent starts for the same quiz/student pair.
        await manager.query(
          `SELECT pg_advisory_xact_lock(hashtext($1), hashtext($2))`,
          [quizId, student.id],
        );

        const attempts = await manager.find(QuizAttempt, {
          where: { quizId, studentId: student.id },
          order: { attemptNumber: 'DESC' },
          lock: { mode: 'pessimistic_write' },
        });

        for (const attempt of attempts) {
          if (
            attempt.status === QuizAttemptStatus.IN_PROGRESS &&
            attempt.expiresAt &&
            now >= attempt.expiresAt
          ) {
            attempt.status = QuizAttemptStatus.EXPIRED;
            attempt.submittedAt = now;
            await manager.save(QuizAttempt, attempt);
            const outcome = await this.gradeObjectiveAnswersInTransaction(
              manager,
              attempt.id,
              { reason: 'AUTO_EXPIRY' },
            );
            quizForNotification = outcome.quiz;
            if (outcome.needsManualGrading) {
              manualAttemptId = attempt.id;
            }
            invalidateCourseId = quiz.courseId;
          }
        }

        const refreshedAttempts = await manager.find(QuizAttempt, {
          where: { quizId, studentId: student.id },
          order: { attemptNumber: 'DESC' },
        });

        // Resume an existing active attempt rather than creating another one.
        const existingActive = refreshedAttempts.find(
          (attempt) => attempt.status === QuizAttemptStatus.IN_PROGRESS,
        );

        if (existingActive) {
          return this.buildAttemptResponse(manager, existingActive);
        }

        if (refreshedAttempts.length >= quiz.maxAttempts) {
          throw new BadRequestException('Maximum attempts reached');
        }

        const maxAttemptNumber = refreshedAttempts.reduce(
          (max, attempt) => Math.max(max, attempt.attemptNumber),
          0,
        );
        const attemptNumber = maxAttemptNumber + 1;

        const durationMinutes = quiz.durationMinutes;
        let expiresAt: Date | null = null;

        if (durationMinutes !== null && durationMinutes > 0) {
          expiresAt = new Date(now.getTime() + durationMinutes * 60 * 1000);
        }

        if (quiz.endAt && (expiresAt === null || quiz.endAt < expiresAt)) {
          expiresAt = quiz.endAt;
        }

        const attempt = manager.create(QuizAttempt, {
          quizId,
          studentId: student.id,
          studentLmsAccessId: access.id,
          attemptNumber,
          startedAt: now,
          expiresAt,
          status: QuizAttemptStatus.IN_PROGRESS,
        });

        const savedAttempt = await manager.save(QuizAttempt, attempt);

        const mappings = await manager.find(QuizQuestionMap, {
          where: { quizId },
          relations: { question: { options: true } },
          order: { displayOrder: 'ASC' },
        });

        if (mappings.length === 0) {
          throw new BadRequestException('This quiz has no questions');
        }

        const orderedMappings = quiz.shuffleQuestions
          ? secureShuffle(mappings)
          : [...mappings];

        const snapshots = orderedMappings.map((mapping, index) => {
          const question = mapping.question;
          const baseOptions = [...(question.options ?? [])].sort(
            (a, b) => a.displayOrder - b.displayOrder,
          );
          const orderedOptions = quiz.shuffleQuestions
            ? secureShuffle(baseOptions)
            : baseOptions;

          const studentSafeOptions = orderedOptions.map (
            (option, optionIndex) => ({
              optionId: option.id,
              optionText: option.optionText,
              displayOrder: optionIndex + 1,
            }),
          );

          const acceptedAnswers =
            question.acceptedAnswers && question.acceptedAnswers.length > 0
              ? question.acceptedAnswers
              : null;

          return manager.create(QuizAttemptQuestion, {
            attemptId: savedAttempt.id,
            questionId: question.id,
            questionTextSnapshot: question.questionText,
            questionTypeSnapshot: question.questionType,
            marksSnapshot:
              mapping.marksOverride !== null &&
              mapping.marksOverride !== undefined
                ? mapping.marksOverride
                : question.marks,
            displayOrder: index + 1,
            optionsSnapshot: studentSafeOptions,
            correctOptionIdsSnapshot: orderedOptions
              .filter((option) => option.isCorrect)
              .map((option) => option.id),
            acceptedAnswersSnapshot: acceptedAnswers,
            caseSensitiveSnapshot: question.caseSensitive ?? false,
            gradingMethodSnapshot: this.resolveGradingMethod({
              questionType: question.questionType,
              acceptedAnswers,
            }),
            gradingConfigVersionSnapshot: 1,
          });
        });

        await manager.save(QuizAttemptQuestion, snapshots);

        return this.buildAttemptResponse(manager, savedAttempt);
      });

      if (invalidateCourseId) {
        await this.invalidateAnalytics(quizId, invalidateCourseId);
      }
      if (quizForNotification && manualAttemptId) {
        await this.notifyManualGradingPending(
          quizForNotification,
          manualAttemptId,
        );
      }

      return response;
    } catch (error) {
      if (
        error instanceof QueryFailedError &&
        (error as QueryFailedError & { driverError?: { code?: string } })
          .driverError?.code === '23505'
      ) {
        // A concurrent request created the active attempt first; return it.
        const active = await this.attemptRepository.findOne({
          where: {
            quizId,
            studentId: student.id,
            status: QuizAttemptStatus.IN_PROGRESS,
          },
        });

        if (active) {
          return this.buildAttemptResponse(this.dataSource.manager, active);
        }
      }

      throw error;
    }
  }

  async saveAttemptAnswer(
    attemptId: string,
    userId: string,
    dto: SaveQuizAnswerDto,
  ) {
    let quizForNotification: Quiz | null = null;
    let manualAttemptId: string | null = null;
    let invalidateCourseId: string | undefined;
    let quizIdForInvalidation: string | undefined;

    const outcome = await this.dataSource.transaction(async (manager) => {
      const student = await this.resolveStudentByUserId(manager, userId);

      const attempt = await manager.findOne(QuizAttempt, {
        where: { id: attemptId, studentId: student.id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!attempt) {
        throw new NotFoundException('Quiz attempt not found');
      }

      if (attempt.status !== QuizAttemptStatus.IN_PROGRESS) {
        throw new BadRequestException('This attempt is no longer active');
      }

      const now = new Date();

      if (attempt.expiresAt && now >= attempt.expiresAt) {
        attempt.status = QuizAttemptStatus.EXPIRED;
        attempt.submittedAt = now;
        await manager.save(QuizAttempt, attempt);
        const grading = await this.gradeObjectiveAnswersInTransaction(
          manager,
          attempt.id,
          { reason: 'AUTO_EXPIRY' },
        );
        quizForNotification = grading.quiz;
        if (grading.needsManualGrading) {
          manualAttemptId = attempt.id;
        }
        invalidateCourseId = grading.quiz?.courseId;
        quizIdForInvalidation = attempt.quizId;
        return { expired: true as const };
      }

      const snapshot = await manager.findOne(QuizAttemptQuestion, {
        where: { attemptId, questionId: dto.questionId },
      });

      if (!snapshot) {
        throw new BadRequestException(
          'Question does not belong to this attempt',
        );
      }

      const questionType =
        snapshot.questionTypeSnapshot as QuizQuestionType;
      const selectedIds = dto.selectedOptionIds ?? [];
      const uniqueSelectedIds = [...new Set(selectedIds)];

      if (uniqueSelectedIds.length !== selectedIds.length) {
        throw new BadRequestException(
          'Duplicate selected option IDs are not allowed',
        );
      }

      const isTextQuestion =
        questionType === QuizQuestionType.SHORT_ANSWER ||
        questionType === QuizQuestionType.ESSAY;

      const allowedIds = new Set(
        this.sanitizeOptionsSnapshot(snapshot.optionsSnapshot).map(
          (option) => option.optionId,
        ),
      );

      if (!isTextQuestion && uniqueSelectedIds.length > 0) {
        const ownedCount = await manager.count(QuizQuestionOption, {
          where: {
            id: In(uniqueSelectedIds),
            questionId: dto.questionId,
          },
        });

        if (
          ownedCount !== uniqueSelectedIds.length ||
          uniqueSelectedIds.some((id) => !allowedIds.has(id))
        ) {
          throw new BadRequestException(
            'One or more selected options are invalid',
          );
        }
      }

      if (isTextQuestion && uniqueSelectedIds.length > 0) {
        throw new BadRequestException(
          'Text questions cannot contain selected options',
        );
      }

      if (
        (questionType === QuizQuestionType.SINGLE_CHOICE ||
          questionType === QuizQuestionType.TRUE_FALSE) &&
        uniqueSelectedIds.length > 1
      ) {
        throw new BadRequestException(
          'Single-choice questions allow only one selected option',
        );
      }

      if (
        !isTextQuestion &&
        (dto.answerText ?? '').trim().length > 0
      ) {
        throw new BadRequestException(
          'Objective questions cannot contain free-text answers',
        );
      }

      let answer = await manager.findOne(QuizAnswer, {
        where: { attemptId, questionId: dto.questionId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!answer) {
        answer = manager.create(QuizAnswer, {
          attemptId,
          questionId: dto.questionId,
        });
      }

      answer.answerText = isTextQuestion ? dto.answerText ?? null : null;
      answer.selectedOptionIds = uniqueSelectedIds;
      const savedAnswer = await manager.save(QuizAnswer, answer);

      await manager.delete(QuizAttemptSelectedOption, {
        answerId: savedAnswer.id,
      });

      if (uniqueSelectedIds.length > 0) {
        await manager.save(
          QuizAttemptSelectedOption,
          uniqueSelectedIds.map((optionId) =>
            manager.create(QuizAttemptSelectedOption, {
              answerId: savedAnswer.id,
              optionId,
            }),
          ),
        );
      }

      return { expired: false as const, questionId: dto.questionId };
    });

    if (outcome.expired) {
      if (quizIdForInvalidation) {
        await this.invalidateAnalytics(quizIdForInvalidation, invalidateCourseId);
      }
      if (quizForNotification && manualAttemptId) {
        await this.notifyManualGradingPending(
          quizForNotification,
          manualAttemptId,
        );
      }
      throw new BadRequestException('The attempt has expired');
    }

    return { saved: true, questionId: outcome.questionId };
  }

  async submitAttempt(
    attemptId: string,
    userId: string,
    requestInfo?: AuditRequestInfo,
  ) {
    let quizForNotification: Quiz | null = null;
    let manualAttemptId: string | null = null;
    let courseIdForInvalidation: string | undefined;
    let quizIdForInvalidation: string | undefined;

    const result = await this.dataSource.transaction(async (manager) => {
      const student = await this.resolveStudentByUserId(manager, userId);

      const attempt = await manager.findOne(QuizAttempt, {
        where: { id: attemptId, studentId: student.id },
        lock: { mode: 'pessimistic_write' },
      });

      if (!attempt) {
        throw new NotFoundException('Quiz attempt not found');
      }

      if (attempt.status !== QuizAttemptStatus.IN_PROGRESS) {
        throw new BadRequestException(
          'Attempt has already been submitted or closed',
        );
      }

      const now = new Date();
      const isExpired = !!(attempt.expiresAt && now >= attempt.expiresAt);

      attempt.status = isExpired
        ? QuizAttemptStatus.EXPIRED
        : QuizAttemptStatus.SUBMITTED;
      attempt.submittedAt = now;

      await manager.save(QuizAttempt, attempt);

      await this.auditLogsService.record(
        {
          actorUserId: userId,
          action: 'QUIZ_ATTEMPT_SUBMITTED',
          entityType: 'QUIZ_ATTEMPT',
          entityId: attempt.id,
          description: `Quiz attempt ${attempt.attemptNumber} submitted with status ${attempt.status}.`,
          newValues: {
            status: attempt.status,
            submittedAt: attempt.submittedAt,
          },
          metadata: {
            quizId: attempt.quizId,
            attemptNumber: attempt.attemptNumber,
          },
          requestId: requestInfo?.requestId ?? null,
          ipAddress: requestInfo?.ipAddress ?? null,
          userAgent: requestInfo?.userAgent ?? null,
        },
        manager,
      );

      const grading = await this.gradeObjectiveAnswersInTransaction(
        manager,
        attempt.id,
        {
          reason: isExpired ? 'AUTO_EXPIRY' : 'AUTO_SUBMIT',
          requestInfo,
        },
      );

      quizForNotification = grading.quiz;
      if (grading.needsManualGrading) {
        manualAttemptId = attempt.id;
      }
      courseIdForInvalidation = grading.quiz?.courseId;
      quizIdForInvalidation = attempt.quizId;

      return {
        attemptId: attempt.id,
        status: grading.attempt.status,
        gradingStatus: grading.attempt.gradingStatus,
        submittedAt: attempt.submittedAt,
      };
    });

    if (quizIdForInvalidation) {
      await this.invalidateAnalytics(
        quizIdForInvalidation,
        courseIdForInvalidation,
      );
    }
    if (quizForNotification && manualAttemptId) {
      await this.notifyManualGradingPending(
        quizForNotification,
        manualAttemptId,
      );
    }

    return result;
  }

  // ---------------------------------------------------------------------------
  // Grading
  // ---------------------------------------------------------------------------

  private async recordGradeHistory(
    manager: EntityManager,
    params: {
      answer: QuizAnswer;
      attemptId: string;
      previousMarksObtained: string | null;
      previousFeedback: string | null;
      previousIsCorrect: boolean | null;
      changedBy: string | null;
      changeReason: string;
    },
  ): Promise<void> {
    const history = manager.create(QuizAnswerGradeHistory, {
      answerId: params.answer.id,
      attemptId: params.attemptId,
      questionId: params.answer.questionId,
      previousMarksObtained: params.previousMarksObtained,
      newMarksObtained: params.answer.marksObtained,
      previousFeedback: params.previousFeedback,
      newFeedback: params.answer.gradingFeedback,
      previousIsCorrect: params.previousIsCorrect,
      newIsCorrect: params.answer.isCorrect,
      changedBy: params.changedBy,
      changeReason: params.changeReason,
    });
    await manager.save(QuizAnswerGradeHistory, history);
  }

  private async gradeObjectiveAnswersInTransaction(
    manager: EntityManager,
    attemptId: string,
    options: {
      reason?: string;
      requestInfo?: AuditRequestInfo;
    } = {},
  ): Promise<ObjectiveGradingOutcome> {
    const attempt = await manager.findOne(QuizAttempt, {
      where: { id: attemptId },
      lock: { mode: 'pessimistic_write' },
    });

    if (!attempt) {
      throw new NotFoundException('Attempt not found');
    }

    if (
      ![
        QuizAttemptStatus.SUBMITTED,
        QuizAttemptStatus.EXPIRED,
        QuizAttemptStatus.GRADED,
      ].includes(attempt.status)
    ) {
      throw new BadRequestException(
        'Only submitted or expired attempts can be graded',
      );
    }

    const snapshots = await manager.find(QuizAttemptQuestion, {
      where: { attemptId },
      order: { displayOrder: 'ASC' },
    });

    const answers = await manager.find(QuizAnswer, {
      where: { attemptId },
    });

    const answerByQuestionId = new Map(
      answers.map((answer) => [answer.questionId, answer]),
    );

    let anyGradeChanged = false;
    const now = new Date();

    for (const snapshot of snapshots) {
      const answer = answerByQuestionId.get(snapshot.questionId);

      if (!answer) {
        continue;
      }

      if (this.isManualQuestion(snapshot)) {
        continue;
      }

      const questionType =
        snapshot.questionTypeSnapshot as QuizQuestionType;

      let isCorrect = false;

      if (
        [
          QuizQuestionType.SINGLE_CHOICE,
          QuizQuestionType.MULTIPLE_CHOICE,
          QuizQuestionType.TRUE_FALSE,
        ].includes(questionType)
      ) {
        const correctIds = this.resolveCorrectOptionIds(snapshot)
          .slice()
          .sort();

        const selected = await manager.find(QuizAttemptSelectedOption, {
          where: { answerId: answer.id },
        });

        const selectedIds = selected
          .map((item) => item.optionId)
          .sort();

        isCorrect =
          correctIds.length > 0 &&
          correctIds.length === selectedIds.length &&
          correctIds.every((id, index) => id === selectedIds[index]);
      }

      if (questionType === QuizQuestionType.SHORT_ANSWER) {
        const acceptedAnswers = snapshot.acceptedAnswersSnapshot ?? [];
        const caseSensitive = snapshot.caseSensitiveSnapshot ?? false;

        const normalize = (value: string) =>
          value.trim().replace(/\s+/g, ' ');

        const submitted = normalize(answer.answerText ?? '');

        isCorrect =
          submitted.length > 0 &&
          acceptedAnswers.some((accepted) => {
            if (caseSensitive) {
              return normalize(accepted) === submitted;
            }
            return normalize(accepted).toLowerCase() === submitted.toLowerCase();
          });
      }

      const marksObtained = isCorrect
        ? Number(snapshot.marksSnapshot)
        : 0;
      const newMarks = marksObtained.toFixed(2);

      const wasUngraded = answer.gradedAt === null;
      const changed =
        answer.isCorrect !== isCorrect ||
        answer.marksObtained !== newMarks;

      if (changed || wasUngraded) {
        const previousMarks = answer.marksObtained;
        const previousIsCorrect = answer.isCorrect;

        answer.isCorrect = isCorrect;
        answer.marksObtained = newMarks;
        answer.gradedAt = now;

        await manager.save(QuizAnswer, answer);

        if (changed || wasUngraded) {
          await this.recordGradeHistory(manager, {
            answer,
            attemptId,
            previousMarksObtained: previousMarks,
            previousFeedback: answer.gradingFeedback,
            previousIsCorrect,
            changedBy: null,
            changeReason:
              options.reason ??
              (wasUngraded ? 'AUTO_GRADE' : 'AUTO_REGRADE'),
          });
        }

        if (changed) {
          anyGradeChanged = true;
        }
      }
    }

    await this.recalculateAttemptGradingSummary(manager, attempt);
    const quiz = await manager.findOne(Quiz, {
      where: { id: attempt.quizId },
    });

    await this.auditLogsService.record(
      {
        actorUserId: null,
        action: 'QUIZ_AUTO_GRADED',
        entityType: 'QUIZ_ATTEMPT',
        entityId: attempt.id,
        description: 'Objective answers graded automatically.',
        newValues: {
          gradingStatus: attempt.gradingStatus,
          status: attempt.status,
          totalMarks: attempt.totalMarks,
          marksObtained: attempt.marksObtained,
        },
        metadata: {
          quizId: attempt.quizId,
          attemptId: attempt.id,
        },
        requestId: options.requestInfo?.requestId ?? null,
        ipAddress: options.requestInfo?.ipAddress ?? null,
        userAgent: options.requestInfo?.userAgent ?? null,
      },
      manager,
    );

    if (anyGradeChanged) {
      await this.auditLogsService.record(
        {
          actorUserId: null,
          action: 'QUIZ_ANSWER_REGRADED',
          entityType: 'QUIZ_ATTEMPT',
          entityId: attempt.id,
          description:
            'One or more objective answer grades changed during automatic grading.',
          metadata: {
            quizId: attempt.quizId,
            attemptId: attempt.id,
          },
          requestId: options.requestInfo?.requestId ?? null,
          ipAddress: options.requestInfo?.ipAddress ?? null,
          userAgent: options.requestInfo?.userAgent ?? null,
        },
        manager,
      );
    }

    if (attempt.gradingStatus === QuizGradingStatus.GRADED) {
      await this.auditLogsService.record(
        {
          actorUserId: null,
          action: 'QUIZ_GRADING_COMPLETED',
          entityType: 'QUIZ_ATTEMPT',
          entityId: attempt.id,
          description: 'All required grading completed for the attempt.',
          metadata: {
            quizId: attempt.quizId,
            attemptId: attempt.id,
          },
          requestId: options.requestInfo?.requestId ?? null,
          ipAddress: options.requestInfo?.ipAddress ?? null,
          userAgent: options.requestInfo?.userAgent ?? null,
        },
        manager,
      );
    }

    return {
      attempt,
      quiz,
      needsManualGrading:
        attempt.gradingStatus === QuizGradingStatus.PARTIALLY_GRADED,
      anyGradeChanged,
    };
  }

  async gradeObjectiveAnswers(
    attemptId: string,
    trainerId: string,
    requestInfo?: AuditRequestInfo,
  ) {
    let quizForNotification: Quiz | null = null;
    let courseId: string | undefined;
    let quizId: string | undefined;

    const result = await this.dataSource.transaction(async (manager) => {
      const attempt = await manager.findOne(QuizAttempt, {
        where: { id: attemptId },
      });

      if (!attempt) {
        throw new NotFoundException('Attempt not found');
      }

      const quiz = await manager.findOne(Quiz, {
        where: { id: attempt.quizId },
      });

      if (!quiz) {
        throw new NotFoundException('Quiz not found');
      }

      await this.lmsAuthorizationService.requireCourseAccess(
        trainerId,
        quiz.courseId,
      );

      const outcome = await this.gradeObjectiveAnswersInTransaction(
        manager,
        attemptId,
        { reason: 'MANUAL_REGRADE', requestInfo },
      );

      quizForNotification = outcome.quiz;
      courseId = quiz.courseId;
      quizId = quiz.id;

      return {
        attemptId,
        status: outcome.attempt.status,
        gradingStatus: outcome.attempt.gradingStatus,
        marksObtained: outcome.attempt.marksObtained,
        totalMarks: outcome.attempt.totalMarks,
        message: 'Objective grading completed',
      };
    });

    if (quizId) {
      await this.invalidateAnalytics(quizId, courseId);
    }
    if (quizForNotification && result.gradingStatus === QuizGradingStatus.PARTIALLY_GRADED) {
      await this.notifyManualGradingPending(quizForNotification, attemptId);
    }

    return result;
  }

  async gradeEssayAnswer(
    answerId: string,
    trainerId: string,
    dto: GradeEssayAnswerDto,
    requestInfo?: AuditRequestInfo,
  ) {
    let quizIdForInvalidation: string | undefined;
    let courseIdForInvalidation: string | undefined;

    const result = await this.dataSource.transaction(async (manager) => {
      const answer = await manager.findOne(QuizAnswer, {
        where: { id: answerId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!answer) {
        throw new NotFoundException('Answer not found');
      }

      const attempt = await manager.findOne(QuizAttempt, {
        where: { id: answer.attemptId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!attempt) {
        throw new NotFoundException('Attempt not found');
      }

      if (
        ![
          QuizAttemptStatus.SUBMITTED,
          QuizAttemptStatus.EXPIRED,
          QuizAttemptStatus.GRADED,
        ].includes(attempt.status)
      ) {
        throw new BadRequestException('Attempt is not ready for grading');
      }

      const quiz = await manager.findOne(Quiz, {
        where: { id: attempt.quizId },
      });

      if (!quiz) {
        throw new NotFoundException('Quiz not found');
      }

      await this.lmsAuthorizationService.requireCourseAccess(
        trainerId,
        quiz.courseId,
      );

      const snapshot = await manager.findOne(QuizAttemptQuestion, {
        where: {
          attemptId: attempt.id,
          questionId: answer.questionId,
        },
      });

      if (!snapshot) {
        throw new NotFoundException('Question snapshot not found');
      }

      if (!this.isManualQuestion(snapshot)) {
        throw new BadRequestException(
          'This endpoint is only for manually graded questions',
        );
      }

      const maxMarks = Number(snapshot.marksSnapshot);

      if (dto.marksObtained < 0 || dto.marksObtained > maxMarks) {
        throw new BadRequestException(
          'Awarded marks exceed the question maximum',
        );
      }

      const wasAlreadyGraded = answer.gradedAt !== null;

      const previousMarksObtained = answer.marksObtained;
      const previousFeedback = answer.gradingFeedback;
      const previousIsCorrect = answer.isCorrect;

      const oldValues = {
        marksObtained: answer.marksObtained,
        feedback: answer.gradingFeedback,
        gradedAt: answer.gradedAt,
        gradedBy: answer.gradedBy,
      };

      answer.marksObtained = dto.marksObtained.toFixed(2);
      answer.gradedBy = trainerId;
      answer.gradingFeedback = dto.feedback ?? null;
      answer.gradedAt = new Date();
      answer.isCorrect = null;

      await manager.save(QuizAnswer, answer);

      await this.recordGradeHistory(manager, {
        answer,
        attemptId: attempt.id,
        previousMarksObtained,
        previousFeedback,
        previousIsCorrect,
        changedBy: trainerId,
        changeReason: wasAlreadyGraded ? 'MANUAL_REGRADE' : 'MANUAL_GRADE',
      });

      await this.recalculateAttemptGradingSummary(manager, attempt);

      await this.auditLogsService.record(
        {
          actorUserId: trainerId,
          action: wasAlreadyGraded
            ? 'QUIZ_ANSWER_REGRADED'
            : 'QUIZ_ESSAY_GRADED',
          entityType: 'QUIZ_ANSWER',
          entityId: answer.id,
          description: wasAlreadyGraded
            ? 'Essay answer regraded by trainer.'
            : 'Essay answer graded by trainer.',
          oldValues,
          newValues: {
            marksObtained: answer.marksObtained,
            feedback: answer.gradingFeedback,
            gradedAt: answer.gradedAt,
            gradedBy: answer.gradedBy,
          },
          metadata: {
            quizId: attempt.quizId,
            attemptId: attempt.id,
            questionId: answer.questionId,
          },
          requestId: requestInfo?.requestId ?? null,
          ipAddress: requestInfo?.ipAddress ?? null,
          userAgent: requestInfo?.userAgent ?? null,
        },
        manager,
      );

      if (attempt.gradingStatus === QuizGradingStatus.GRADED) {
        await this.auditLogsService.record(
          {
            actorUserId: trainerId,
            action: 'QUIZ_GRADING_COMPLETED',
            entityType: 'QUIZ_ATTEMPT',
            entityId: attempt.id,
            description: 'All required grading completed for the attempt.',
            metadata: {
              quizId: attempt.quizId,
              attemptId: attempt.id,
            },
            requestId: requestInfo?.requestId ?? null,
            ipAddress: requestInfo?.ipAddress ?? null,
            userAgent: requestInfo?.userAgent ?? null,
          },
          manager,
        );
      }

      quizIdForInvalidation = quiz.id;
      courseIdForInvalidation = quiz.courseId;

      return {
        answerId: answer.id,
        attemptId: attempt.id,
        marksObtained: answer.marksObtained,
        gradingStatus: attempt.gradingStatus,
        attemptStatus: attempt.status,
      };
    });

    if (quizIdForInvalidation) {
      await this.invalidateAnalytics(
        quizIdForInvalidation,
        courseIdForInvalidation,
      );
    }

    return result;
  }

  /**
   * Recalculates the attempt's grading status, total marks and marks obtained.
   * Unanswered manual questions do not block completion; answered manual
   * questions must be graded first. Expired attempts keep their expired status.
   */
  private async recalculateAttemptGradingSummary(
    manager: EntityManager,
    attempt: QuizAttempt,
  ): Promise<void> {
    const snapshots = await manager.find(QuizAttemptQuestion, {
      where: { attemptId: attempt.id },
    });

    const answers = await manager.find(QuizAnswer, {
      where: { attemptId: attempt.id },
    });

    const answerByQuestionId = new Map(
      answers.map((answer) => [answer.questionId, answer]),
    );

    let totalMarks = 0;
    let marksObtained = 0;
    let manualPendingCount = 0;

    for (const snapshot of snapshots) {
      const marks = Number(snapshot.marksSnapshot);
      totalMarks += marks;

      const answer = answerByQuestionId.get(snapshot.questionId);

      if (answer) {
        marksObtained += Number(answer.marksObtained ?? 0);

        if (this.isManualQuestion(snapshot) && answer.gradedAt === null) {
          manualPendingCount += 1;
        }
      }
      // Unanswered questions count as zero.
    }

    const gradingStatus =
      manualPendingCount === 0
        ? QuizGradingStatus.GRADED
        : QuizGradingStatus.PARTIALLY_GRADED;

    attempt.gradingStatus = gradingStatus;
    attempt.totalMarks = totalMarks.toFixed(2);
    attempt.marksObtained = marksObtained.toFixed(2);

    if (gradingStatus === QuizGradingStatus.GRADED) {
      if (attempt.status === QuizAttemptStatus.SUBMITTED) {
        attempt.status = QuizAttemptStatus.GRADED;
      }
      // Preserve EXPIRED status, but record when grading finished.
      attempt.gradedAt = attempt.gradedAt ?? new Date();
    }

    await manager.save(QuizAttempt, attempt);
  }

  private async calculateAttemptResult(
    manager: EntityManager,
    attempt: QuizAttempt,
    quiz?: Quiz,
  ) {
    const targetQuiz =
      quiz ??
      (await manager.findOne(Quiz, {
        where: { id: attempt.quizId },
      }));

    if (!targetQuiz) {
      throw new NotFoundException('Quiz not found');
    }

    const snapshots = await manager.find(QuizAttemptQuestion, {
      where: { attemptId: attempt.id },
    });

    const answers = await manager.find(QuizAnswer, {
      where: { attemptId: attempt.id },
    });

    const totalMarks = snapshots.reduce(
      (sum, question) => sum + Number(question.marksSnapshot),
      0,
    );

    const marksObtained = answers.reduce(
      (sum, answer) => sum + Number(answer.marksObtained ?? 0),
      0,
    );

    const percentage =
      totalMarks > 0 ? (marksObtained / totalMarks) * 100 : 0;

    const isPassed = marksObtained >= Number(targetQuiz.passMarks);

    return {
      totalMarks: totalMarks.toFixed(2),
      marksObtained: marksObtained.toFixed(2),
      percentage: Number(percentage.toFixed(2)),
      isPassed,
    };
  }

  async publishAttemptResult(
    attemptId: string,
    trainerId: string,
    publicationNote?: string,
    requestInfo?: AuditRequestInfo,
  ) {
    let studentUserId: string | null = null;
    let quizTitle: string | undefined;
    let quizIdForNotification: string | undefined;
    let isPassed: boolean | undefined;
    let percentage: number | undefined;
    let courseIdForInvalidation: string | undefined;
    let quizIdForInvalidation: string | undefined;

    const result = await this.dataSource.transaction(async (manager) => {
      const attempt = await manager.findOne(QuizAttempt, {
        where: { id: attemptId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!attempt) {
        throw new NotFoundException('Attempt not found');
      }

      const fullyGraded =
        attempt.gradingStatus === QuizGradingStatus.GRADED &&
        (attempt.status === QuizAttemptStatus.GRADED ||
          attempt.status === QuizAttemptStatus.EXPIRED);

      if (!fullyGraded) {
        throw new BadRequestException(
          'The attempt must be fully graded before publication',
        );
      }

      if (attempt.isPublished) {
        throw new BadRequestException(
          'This result has already been published',
        );
      }

      const quiz = await manager.findOne(Quiz, {
        where: { id: attempt.quizId },
      });

      if (!quiz) {
        throw new NotFoundException('Quiz not found');
      }

      await this.lmsAuthorizationService.requireCourseAccess(
        trainerId,
        quiz.courseId,
      );

      const calculated = await this.calculateAttemptResult(
        manager,
        attempt,
        quiz,
      );

      const oldValues = {
        status: attempt.status,
        totalMarks: attempt.totalMarks,
        marksObtained: attempt.marksObtained,
        isPassed: attempt.isPassed,
        isPublished: attempt.isPublished,
        resultPublishedAt: attempt.resultPublishedAt,
        publishedBy: attempt.publishedBy,
      };

      // Publication finalizes expired-but-graded attempts into graded status.
      attempt.status = QuizAttemptStatus.GRADED;
      attempt.totalMarks = calculated.totalMarks;
      attempt.marksObtained = calculated.marksObtained;
      attempt.isPassed = calculated.isPassed;
      attempt.isPublished = true;
      attempt.resultPublishedAt = new Date();
      attempt.publishedBy = trainerId;

      await manager.save(QuizAttempt, attempt);

      await this.auditLogsService.record(
        {
          actorUserId: trainerId,
          action: 'QUIZ_RESULT_PUBLISHED',
          entityType: 'QUIZ_ATTEMPT',
          entityId: attempt.id,
          description: `Result published.${
            publicationNote ? ` ${publicationNote}` : ''
          }`,
          oldValues,
          newValues: {
            status: attempt.status,
            totalMarks: attempt.totalMarks,
            marksObtained: attempt.marksObtained,
            isPassed: attempt.isPassed,
            isPublished: attempt.isPublished,
            resultPublishedAt: attempt.resultPublishedAt,
            publishedBy: attempt.publishedBy,
          },
          metadata: {
            quizId: attempt.quizId,
            attemptId: attempt.id,
            publicationNote: publicationNote ?? null,
          },
          requestId: requestInfo?.requestId ?? null,
          ipAddress: requestInfo?.ipAddress ?? null,
          userAgent: requestInfo?.userAgent ?? null,
        },
        manager,
      );

      const access = await manager.findOne(StudentLmsAccess, {
        where: { id: attempt.studentLmsAccessId },
        relations: { student: true },
      });
      studentUserId = access?.student?.userId ?? null;

      quizTitle = quiz.title;
      quizIdForNotification = quiz.id;
      isPassed = calculated.isPassed;
      percentage = calculated.percentage;
      quizIdForInvalidation = quiz.id;
      courseIdForInvalidation = quiz.courseId;

      return {
        attemptId: attempt.id,
        isPublished: attempt.isPublished,
        resultPublishedAt: attempt.resultPublishedAt,
        ...calculated,
        publicationNote,
      };
    });

    if (quizIdForInvalidation) {
      await this.invalidateAnalytics(
        quizIdForInvalidation,
        courseIdForInvalidation,
      );
    }

    if (studentUserId && quizTitle && quizIdForNotification && isPassed !== undefined && percentage !== undefined) {
      try {
        await this.notificationService.sendNotification({
          userId: studentUserId,
          category: NotificationCategory.LMS,
          eventKey: 'quiz.result.published',
          title: 'Quiz Result Published',
          message: `Your result for the quiz "${quizTitle}" has been published.`,
          data: {
            quizId: quizIdForNotification,
            attemptId,
            isPassed,
            percentage,
          },
          actionUrl: `/quizzes/${quizIdForNotification}/attempts/${attemptId}/my-result`,
          priority: NotificationPriority.NORMAL,
          channels: [NotificationChannel.IN_APP],
          mandatory: false,
        });
      } catch (error) {
        this.logger.warn(
          `Failed to notify student for published result ${attemptId}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }

    return result;
  }

  async publishAllCompletedResults(
    quizId: string,
    trainerId: string,
    requestInfo?: AuditRequestInfo,
  ) {
    const quiz = await this.quizRepository.findOne({
      where: { id: quizId },
    });

    if (!quiz) {
      throw new NotFoundException('Quiz not found');
    }

    await this.lmsAuthorizationService.requireCourseAccess(
      trainerId,
      quiz.courseId,
    );

    const attempts = await this.attemptRepository.find({
      where: {
        quizId,
        gradingStatus: QuizGradingStatus.GRADED,
        status: In([
          QuizAttemptStatus.GRADED,
          QuizAttemptStatus.EXPIRED,
        ]),
        isPublished: false,
      },
    });

    const published: string[] = [];
    const skipped: string[] = [];

    for (const attempt of attempts) {
      try {
        await this.publishAttemptResult(
          attempt.id,
          trainerId,
          undefined,
          requestInfo,
        );
        published.push(attempt.id);
      } catch (error) {
        skipped.push(attempt.id);

        try {
          await this.auditLogsService.record({
            actorUserId: trainerId,
            action: 'QUIZ_RESULT_PUBLISH_FAILED',
            entityType: 'QUIZ_ATTEMPT',
            entityId: attempt.id,
            description: `Bulk publication failed: ${
              error instanceof Error ? error.message : String(error)
            }`,
            metadata: { quizId, attemptId: attempt.id },
            requestId: requestInfo?.requestId ?? null,
          });
        } catch {
          // Audit failures must not block the bulk operation.
        }
      }
    }

    await this.auditLogsService.record({
      actorUserId: trainerId,
      action: 'QUIZ_RESULT_PUBLISHED',
      entityType: 'QUIZ',
      entityId: quizId,
      description: `Bulk published ${published.length} result(s)${
        skipped.length > 0 ? `; ${skipped.length} skipped` : ''
      }.`,
      metadata: {
        quizId,
        publishedCount: published.length,
        skippedCount: skipped.length,
        publishedAttemptIds: published,
        skippedAttemptIds: skipped,
      },
      requestId: requestInfo?.requestId ?? null,
    });

    await this.invalidateAnalytics(quizId, quiz.courseId);

    return {
      quizId,
      publishedCount: published.length,
      skippedCount: skipped.length,
      publishedAttemptIds: published,
      skippedAttemptIds: skipped,
    };
  }

  // ---------------------------------------------------------------------------
  // Student results / review
  // ---------------------------------------------------------------------------

  async getStudentResult(attemptId: string, userId: string) {
    const student = await this.studentRepository.findOne({
      where: { userId },
    });

    if (!student) {
      throw new ForbiddenException('Student profile not found');
    }

    const attempt = await this.attemptRepository.findOne({
      where: { id: attemptId },
    });

    if (!attempt) {
      throw new NotFoundException('Result not found');
    }

    if (attempt.studentId !== student.id) {
      throw new ForbiddenException('You can only view your own results');
    }

    if (!attempt.isPublished) {
      throw new ForbiddenException('This result has not been published');
    }

    const quiz = await this.quizRepository.findOne({
      where: { id: attempt.quizId },
    });

    if (!quiz) {
      throw new NotFoundException('Quiz not found');
    }

    if (!quiz.showResults) {
      return {
        attemptId: attempt.id,
        resultPublished: true,
        detailsAvailable: false,
        message: 'Your result has been published',
      };
    }

    const total = Number(attempt.totalMarks ?? 0);
    const obtained = Number(attempt.marksObtained ?? 0);
    const percentage = total > 0 ? (obtained / total) * 100 : 0;

    return {
      attemptId: attempt.id,
      quizId: attempt.quizId,
      attemptNumber: attempt.attemptNumber,
      totalMarks: attempt.totalMarks ?? '0.00',
      marksObtained: attempt.marksObtained ?? '0.00',
      percentage: Number(percentage.toFixed(2)),
      isPassed: attempt.isPassed ?? false,
      gradingStatus: attempt.gradingStatus,
      resultPublishedAt: attempt.resultPublishedAt,
    };
  }

  async reviewStudentAttempt(attemptId: string, userId: string) {
    const student = await this.studentRepository.findOne({
      where: { userId },
    });

    if (!student) {
      throw new ForbiddenException('Student profile not found');
    }

    const attempt = await this.attemptRepository.findOne({
      where: { id: attemptId },
    });

    if (!attempt) {
      throw new NotFoundException('Attempt not found');
    }

    if (attempt.studentId !== student.id) {
      throw new ForbiddenException(
        'You can only review your own attempts',
      );
    }

    if (!attempt.isPublished) {
      throw new ForbiddenException('Attempt review is not available yet');
    }

    const quiz = await this.quizRepository.findOne({
      where: { id: attempt.quizId },
    });

    if (!quiz) {
      throw new NotFoundException('Quiz not found');
    }

    if (!quiz.showResults) {
      throw new ForbiddenException('Detailed result review is disabled');
    }

    const snapshots = await this.attemptQuestionRepository.find({
      where: { attemptId },
      order: { displayOrder: 'ASC' },
    });

    const answers = await this.answerRepository.find({
      where: { attemptId },
    });

    const answerByQuestionId = new Map(
      answers.map((answer) => [answer.questionId, answer]),
    );

    const answerIds = answers.map((answer) => answer.id);
    const selectedOptions =
      answerIds.length > 0
        ? await this.selectedOptionRepository.find({
            where: { answerId: In(answerIds) },
          })
        : [];

    const selectedByAnswerId = new Map<string, string[]>();
    for (const selected of selectedOptions) {
      const ids = selectedByAnswerId.get(selected.answerId) ?? [];
      ids.push(selected.optionId);
      selectedByAnswerId.set(selected.answerId, ids);
    }

    const review: Array<Record<string, unknown>> = [];

    for (const snapshot of snapshots) {
      const answer = answerByQuestionId.get(snapshot.questionId);
      const questionType =
        snapshot.questionTypeSnapshot as QuizQuestionType;
      const isObjective =
        questionType === QuizQuestionType.SINGLE_CHOICE ||
        questionType === QuizQuestionType.MULTIPLE_CHOICE ||
        questionType === QuizQuestionType.TRUE_FALSE;

      const selectedOptionIds = answer
        ? selectedByAnswerId.get(answer.id) ?? []
        : [];

      const safeOptions = this.sanitizeOptionsSnapshot(
        snapshot.optionsSnapshot,
      );

      const selectedOptionsResponse = safeOptions
        .filter((option) => selectedOptionIds.includes(option.optionId))
        .map((option) => ({
          optionId: option.optionId,
          optionText: option.optionText,
        }));

      let correctAnswers:
        | Array<{ optionId: string; optionText: string }>
        | undefined = undefined;

      if (quiz.showCorrectAnswers && isObjective) {
        const correctIds = new Set(this.resolveCorrectOptionIds(snapshot));
        correctAnswers = safeOptions
          .filter((option) => correctIds.has(option.optionId))
          .map((option) => ({
            optionId: option.optionId,
            optionText: option.optionText,
          }));
      }

      review.push({
        questionId: snapshot.questionId,
        questionText: snapshot.questionTextSnapshot,
        questionType: snapshot.questionTypeSnapshot,
        marks: snapshot.marksSnapshot,
        selectedOptions: selectedOptionsResponse,
        answerText: answer?.answerText ?? null,
        marksObtained: answer?.marksObtained ?? '0.00',
        feedback: quiz.showFeedback
          ? answer?.gradingFeedback ?? null
          : null,
        correctAnswers,
      });
    }

    return review;
  }

  async getQuizAttempts(
    quizId: string,
    userId: string,
    query: QueryQuizAttemptsDto,
  ) {
    const quiz = await this.quizRepository.findOne({
      where: { id: quizId },
    });

    if (!quiz) {
      throw new NotFoundException('Quiz not found');
    }

    await this.lmsAuthorizationService.requireCourseAccess(
      userId,
      quiz.courseId,
    );

    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const qb = this.attemptRepository
      .createQueryBuilder('attempt')
      .leftJoinAndSelect('attempt.student', 'student')
      .leftJoinAndSelect('attempt.access', 'access')
      .where('attempt.quizId = :quizId', { quizId });

    if (query.studentId) {
      qb.andWhere(
        '(attempt.studentId = :studentId OR student.userId = :studentId)',
        { studentId: query.studentId },
      );
    }

    if (query.status) {
      qb.andWhere('attempt.status = :status', {
        status: query.status,
      });
    }

    if (query.gradingStatus) {
      qb.andWhere('attempt.gradingStatus = :gradingStatus', {
        gradingStatus: query.gradingStatus,
      });
    }

    if (query.isPublished !== undefined) {
      qb.andWhere('attempt.isPublished = :isPublished', {
        isPublished: query.isPublished,
      });
    }

    qb.orderBy('attempt.attemptNumber', 'ASC')
      .addOrderBy('attempt.createdAt', 'DESC')
      .skip(skip)
      .take(limit);

    const [attempts, total] = await qb.getManyAndCount();

    return {
      data: attempts.map((attempt) => ({
        attemptId: attempt.id,
        studentId: attempt.student?.id ?? attempt.studentId,
        student: {
          id: attempt.student?.id,
          studentCode: attempt.student?.studentCode,
          firstName: attempt.student?.firstName,
          lastName: attempt.student?.lastName,
          email: attempt.student?.email,
          userId: attempt.student?.userId,
        },
        attemptNumber: attempt.attemptNumber,
        status: attempt.status,
        gradingStatus: attempt.gradingStatus,
        marksObtained: attempt.marksObtained,
        totalMarks: attempt.totalMarks,
        isPassed: attempt.isPassed,
        isPublished: attempt.isPublished,
        resultPublishedAt: attempt.resultPublishedAt,
        submittedAt: attempt.submittedAt,
      })),
      pagination: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  // ---------------------------------------------------------------------------
  // Background expiry support
  // ---------------------------------------------------------------------------

  async expireAttemptIfNeeded(
    attemptId: string,
    now = new Date(),
  ): Promise<boolean> {
    let quizForNotification: Quiz | null = null;
    let manualAttemptId: string | null = null;
    let quizIdForInvalidation: string | undefined;
    let courseIdForInvalidation: string | undefined;

    const expired = await this.dataSource.transaction(async (manager) => {
      const attempt = await manager.findOne(QuizAttempt, {
        where: { id: attemptId },
        lock: { mode: 'pessimistic_write' },
      });

      if (!attempt || attempt.status !== QuizAttemptStatus.IN_PROGRESS) {
        return false;
      }

      if (!attempt.expiresAt || now < attempt.expiresAt) {
        return false;
      }

      attempt.status = QuizAttemptStatus.EXPIRED;
      attempt.submittedAt = now;
      await manager.save(QuizAttempt, attempt);

      await this.auditLogsService.record(
        {
          actorUserId: null,
          action: 'QUIZ_ATTEMPT_EXPIRED',
          entityType: 'QUIZ_ATTEMPT',
          entityId: attempt.id,
          description: 'Quiz attempt expired and was closed automatically.',
          newValues: {
            status: attempt.status,
            submittedAt: attempt.submittedAt,
          },
          metadata: {
            quizId: attempt.quizId,
            attemptId: attempt.id,
          },
        },
        manager,
      );

      const grading = await this.gradeObjectiveAnswersInTransaction(
        manager,
        attempt.id,
        { reason: 'AUTO_EXPIRY' },
      );

      quizForNotification = grading.quiz;
      if (grading.needsManualGrading) {
        manualAttemptId = attempt.id;
      }
      quizIdForInvalidation = attempt.quizId;
      courseIdForInvalidation = grading.quiz?.courseId;

      return true;
    });

    if (expired) {
      if (quizIdForInvalidation) {
        await this.invalidateAnalytics(
          quizIdForInvalidation,
          courseIdForInvalidation,
        );
      }
      if (quizForNotification && manualAttemptId) {
        await this.notifyManualGradingPending(
          quizForNotification,
          manualAttemptId,
        );
      }
    }

    return expired;
  }

  async expireOverdueAttempts(now = new Date()): Promise<number> {
    let processed = 0;

    for (;;) {
      let overdue: QuizAttempt[];

      try {
        overdue = await this.attemptRepository
          .createQueryBuilder('attempt')
          .select(['attempt.id'])
          .where('attempt.status = :status', {
            status: QuizAttemptStatus.IN_PROGRESS,
          })
          .andWhere('attempt.expiresAt IS NOT NULL')
          .andWhere('attempt.expiresAt <= :now', { now })
          .orderBy('attempt.expiresAt', 'ASC')
          .take(EXPIRY_JOB_BATCH_SIZE)
          .getMany();
      } catch (error) {
        // The expires_at column is added by migration
        // 1799500000000-AddQuizPublishAndAttemptFields. If that migration
        // has not yet been applied, the column does not exist and there is
        // nothing to expire; return 0 instead of failing every interval.
        if (
          error instanceof QueryFailedError &&
          (error as QueryFailedError & { driverError?: { code?: string } })
            .driverError?.code === '42703'
        ) {
          this.logger.warn(
            'quiz_attempts.expires_at column does not exist; run pending migrations to enable attempt expiry.',
          );
          return 0;
        }
        throw error;
      }

      if (overdue.length === 0) {
        break;
      }

      let changedInBatch = 0;

      for (const attempt of overdue) {
        try {
          const changed = await this.expireAttemptIfNeeded(attempt.id, now);
          if (changed) {
            changedInBatch += 1;
            processed += 1;
          }
        } catch (error) {
          this.logger.error(
            `Failed to expire quiz attempt ${attempt.id}: ${
              error instanceof Error ? error.message : String(error)
            }`,
          );
        }
      }

      if (overdue.length < EXPIRY_JOB_BATCH_SIZE || changedInBatch === 0) {
        break;
      }
    }

    return processed;
  }

  // ---------------------------------------------------------------------------
  // Shared helpers
  // ---------------------------------------------------------------------------

  private async invalidateAnalytics(
    quizId: string,
    courseId?: string,
  ): Promise<void> {
    await this.analyticsCache.invalidateQuiz(quizId, courseId);
  }

  private async invalidateAnalyticsInTransaction(
    _manager: EntityManager,
    _quizId: string,
    _courseId?: string,
  ): Promise<void> {
    // Cache invalidation is deliberately deferred until after commit via
    // invalidateAnalytics(); this placeholder documents the intent and keeps
    // the call sites explicit without risking stale post-rollback writes.
  }

  private async notifyManualGradingPending(
    quiz: Quiz,
    attemptId: string,
  ): Promise<void> {
    if (!quiz.createdBy) {
      return;
    }

    try {
      await this.notificationService.sendNotification({
        userId: quiz.createdBy,
        category: NotificationCategory.LMS,
        eventKey: 'quiz.manual.grading.pending',
        title: 'Manual Grading Pending',
        message: `The quiz "${quiz.title}" has answers awaiting manual grading.`,
        data: {
          quizId: quiz.id,
          attemptId,
        },
        actionUrl: `/quizzes/${quiz.id}/attempts`,
        priority: NotificationPriority.NORMAL,
        channels: [NotificationChannel.IN_APP],
        mandatory: false,
      });
    } catch (error) {
      this.logger.warn(
        `Failed to notify trainer for manual grading on quiz ${quiz.id}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private async notifyQuizPublished(quiz: Quiz): Promise<void> {
    try {
      const accesses = await this.studentLmsAccessRepository
        .createQueryBuilder('access')
        .innerJoin('access.batch', 'batch')
        .innerJoin('access.student', 'student')
        .where('batch.courseId = :courseId', { courseId: quiz.courseId })
        .andWhere('access.status = :status', {
          status: StudentLmsAccessStatus.ACTIVE,
        })
        .select(['access.id', 'student.userId'])
        .getRawMany<{ student_user_id: string | null }>();

      const userIds = [
        ...new Set(
          accesses
            .map((row) => row.student_user_id)
            .filter((id): id is string => !!id),
        ),
      ];

      for (const userId of userIds.slice(0, 500)) {
        try {
          await this.notificationService.sendNotification({
            userId,
            category: NotificationCategory.LMS,
            eventKey: 'quiz.published',
            title: 'Quiz Published',
            message: `The quiz "${quiz.title}" has been published and is now available.`,
            data: {
              quizId: quiz.id,
              courseId: quiz.courseId,
            },
            actionUrl: `/quizzes/${quiz.id}`,
            priority: NotificationPriority.NORMAL,
            channels: [NotificationChannel.IN_APP],
            mandatory: false,
          });
        } catch {
          // Per-recipient notification failures must not block publishing.
        }
      }
    } catch (error) {
      this.logger.warn(
        `Failed to notify students for published quiz ${quiz.id}: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
