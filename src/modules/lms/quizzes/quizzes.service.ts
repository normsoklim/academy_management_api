import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository, In } from 'typeorm';

import { Quiz } from '../entities/quiz.entity.js';
import { QuizQuestion } from '../entities/quiz-question.entity.js';
import { QuizQuestionOption } from '../entities/quiz-question-option.entity.js';
import { QuizQuestionMap } from './entities/quiz-question-map.entity.js';
import { QuizAttempt } from '../entities/quiz-attempt.entity.js';
import { QuizAttemptQuestion } from './entities/quiz-attempt-question.entity.js';
import { QuizAnswer } from '../entities/quiz-answer.entity.js';
import { QuizAttemptSelectedOption } from './entities/quiz-attempt-selected-option.entity.js';
import { QuizStatus } from '../enums/quiz-status.enum.js';
import { QuizQuestionType } from '../enums/quiz-question-type.enum.js';

@Injectable()
export class QuizzesService {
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
    private readonly dataSource: DataSource,
  ) {}

  async findAll(): Promise<Quiz[]> {
    return this.quizRepository.find({
      order: { createdAt: 'DESC' },
    });
  }

  async findOne(id: string): Promise<Quiz> {
    const quiz = await this.quizRepository.findOne({
      where: { id },
    });

    if (!quiz) {
      throw new NotFoundException('Quiz not found');
    }

    return quiz;
  }

  async createQuiz(
    courseId: string,
    trainerId: string,
    title: string,
    description?: string,
    durationMinutes?: number,
    totalMarks?: number,
    passMarks?: number,
    maxAttempts?: number,
    randomizeQuestions?: boolean,
    randomizeAnswers?: boolean,
    startAt?: Date,
    endAt?: Date,
    showResults?: boolean,
  ): Promise<Quiz> {
    const quiz = this.quizRepository.create({
      courseId,
      createdBy: trainerId,
      title,
      description: description ?? null,
      durationMinutes: durationMinutes ?? null,
      totalMarks: totalMarks ?? '0.00',
      passMarks: passMarks ?? '0.00',
      maxAttempts: maxAttempts ?? 1,
      shuffleQuestions: randomizeQuestions ?? false,
      showCorrectAnswers: false,
      status: QuizStatus.DRAFT,
      showResults: showResults ?? false,
    } as unknown as Quiz);

    return this.quizRepository.save(quiz);
  }

  async publishQuiz(id: string, trainerId: string): Promise<Quiz> {
    const quiz = await this.findOne(id);

    if (quiz.createdBy !== trainerId) {
      throw new ForbiddenException(
        'You are not authorized to publish this quiz',
      );
    }

    if (quiz.status !== QuizStatus.DRAFT) {
      throw new BadRequestException(
        'Only draft quizzes can be published',
      );
    }

    quiz.status = QuizStatus.PUBLISHED;

    return this.quizRepository.save(quiz);
  }

  async closeQuiz(id: string, trainerId: string): Promise<Quiz> {
    const quiz = await this.findOne(id);

    if (quiz.createdBy !== trainerId) {
      throw new ForbiddenException(
        'You are not authorized to close this quiz',
      );
    }

    if (quiz.status !== QuizStatus.PUBLISHED) {
      throw new BadRequestException(
        'Only published quizzes can be closed',
      );
    }

    quiz.status = QuizStatus.ARCHIVED;

    return this.quizRepository.save(quiz);
  }

  async createQuestion(
    courseId: string,
    trainerId: string,
    questionText: string,
    questionType: QuizQuestionType,
    marks: number,
    explanation?: string,
    options?: Array<{ optionText: string; isCorrect?: boolean; displayOrder?: number }>,
  ): Promise<QuizQuestion> {
    this.validateQuestionOptions(questionType, options);

    return this.dataSource.transaction(async (manager) => {
      const question = manager.create(QuizQuestion, {
        courseId,
        trainerId,
        questionText,
        questionType,
        marks: marks.toFixed(2),
        explanation: explanation ?? null,
        isActive: true,
      } as unknown as QuizQuestion);

      const savedQuestion = await manager.save(question);

      if (options && options.length > 0) {
        const questionOptions = options.map((option, index) =>
          manager.create(QuizQuestionOption, {
            questionId: savedQuestion.id,
            optionText: option.optionText,
            isCorrect: option.isCorrect ?? false,
            displayOrder: option.displayOrder ?? index + 1,
          }),
        );

        await manager.save(questionOptions);
      }

      return savedQuestion;
    });
  }

  private validateQuestionOptions(
    questionType: QuizQuestionType,
    options?: Array<{ optionText: string; isCorrect?: boolean; displayOrder?: number }>,
  ): void {
    const opts = options ?? [];
    const correctCount = opts.filter((o) => o.isCorrect === true).length;

    switch (questionType) {
      case QuizQuestionType.SINGLE_CHOICE:
        if (opts.length < 2 || correctCount !== 1) {
          throw new BadRequestException(
            'Single-choice questions require at least two options and exactly one correct answer',
          );
        }
        break;

      case QuizQuestionType.MULTIPLE_CHOICE:
        if (opts.length < 2 || correctCount < 1) {
          throw new BadRequestException(
            'Multiple-choice questions require at least two options and at least one correct answer',
          );
        }
        break;

      case QuizQuestionType.TRUE_FALSE:
        if (
          opts.length !== 2 ||
          correctCount !== 1 ||
          !opts.some((o) => o.optionText.trim().toLowerCase() === 'true') ||
          !opts.some((o) => o.optionText.trim().toLowerCase() === 'false')
        ) {
          throw new BadRequestException(
            'True/False questions require True and False options with exactly one correct answer',
          );
        }
        break;

      case QuizQuestionType.SHORT_ANSWER:
      case QuizQuestionType.ESSAY:
        if (opts.length > 0) {
          throw new BadRequestException(
            'This question type does not support multiple-choice options',
          );
        }
        break;

      default:
        throw new BadRequestException('Unsupported question type');
    }
  }

  async addQuestionsToQuiz(
    quizId: string,
    questionIds: string[],
    trainerId: string,
    marksOverrides?: Record<string, number>,
  ): Promise<QuizQuestionMap[]> {
    const quiz = await this.findOne(quizId);

    if (quiz.createdBy !== trainerId) {
      throw new ForbiddenException(
        'You are not authorized to modify this quiz',
      );
    }

    if (quiz.status !== QuizStatus.DRAFT) {
      throw new BadRequestException(
        'Only draft quizzes can have questions added',
      );
    }

    const questions = await this.questionRepository.find({
      where: { id: In(questionIds) },
    });

    if (questions.length !== questionIds.length) {
      throw new BadRequestException(
        'One or more questions are invalid or unavailable',
      );
    }

    // Check for duplicates
    const existingMaps = await this.questionMapRepository.find({
      where: { quizId },
    });
    const existingQuestionIds = new Set(existingMaps.map((m) => m.questionId));
    const duplicateIds = questionIds.filter((id) => existingQuestionIds.has(id));
    if (duplicateIds.length > 0) {
      throw new BadRequestException(
        `Questions already added to this quiz: ${duplicateIds.join(', ')}`,
      );
    }

    return this.dataSource.transaction(async (manager) => {
      const maps: QuizQuestionMap[] = [];

      for (let i = 0; i < questionIds.length; i++) {
        const questionId = questionIds[i];
        const marksOverride = marksOverrides?.[questionId];

        const map = manager.create(QuizQuestionMap, {
          quizId,
          questionId,
          marksOverride: marksOverride?.toFixed(2) ?? null,
          displayOrder: i,
        } as unknown as QuizQuestionMap);

        const savedMap = await manager.save(map);
        maps.push(savedMap);
      }

      return maps;
    });
  }

  async removeQuestionFromQuiz(
    quizId: string,
    questionId: string,
    trainerId: string,
  ): Promise<void> {
    const quiz = await this.findOne(quizId);

    if (quiz.createdBy !== trainerId) {
      throw new ForbiddenException(
        'You are not authorized to modify this quiz',
      );
    }

    if (quiz.status !== QuizStatus.DRAFT) {
      throw new BadRequestException(
        'Only draft quizzes can have questions removed',
      );
    }

    await this.questionMapRepository.delete({ quizId, questionId });
  }

  async getQuizQuestions(quizId: string): Promise<QuizQuestionMap[]> {
    return this.questionMapRepository.find({
      where: { quizId },
      order: { displayOrder: 'ASC' },
    });
  }
}
