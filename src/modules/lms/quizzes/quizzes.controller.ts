import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../../permissions/guards/permissions.guard.js';
import { RequirePermissions } from '../../permissions/decorators/require-permissions.decorator.js';
import { RateLimitGuard } from '../../../common/guards/rate-limit.guard.js';
import { RateLimit } from '../../../common/decorators/rate-limit.decorator.js';
import { getRequestInfo } from '../../../common/request-info.js';

import { QuizzesService } from './quizzes.service.js';
import { CreateQuizDto } from './dto/create-quiz.dto.js';
import { UpdateQuizDto } from './dto/update-quiz.dto.js';
import { CreateQuestionDto } from './dto/create-question.dto.js';
import { UpdateQuestionDto } from './dto/update-question.dto.js';
import { AddQuestionsToQuizDto } from './dto/add-questions-to-quiz.dto.js';
import { PublishQuizDto } from './dto/publish-quiz.dto.js';
import { SaveQuizAnswerDto } from './dto/save-quiz-answer.dto.js';
import { GradeEssayAnswerDto } from './dto/grade-essay-answer.dto.js';
import { PublishQuizResultDto } from './dto/publish-quiz-result.dto.js';
import { QueryQuizAttemptsDto } from './dto/query-quiz-attempts.dto.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email?: string;
    role?: string;
    [key: string]: unknown;
  };
}

@ApiTags('Quizzes')
@ApiBearerAuth()
@Controller('quizzes')
@UseGuards(JwtAuthGuard, PermissionsGuard, RateLimitGuard)
export class QuizzesController {
  constructor(private readonly quizzesService: QuizzesService) {}

  @Post()
  @RequirePermissions('quiz.create')
  @RateLimit({ points: 30, duration: 60 })
  @ApiOperation({ summary: 'Create a draft quiz' })
  create(
    @Body() dto: CreateQuizDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.quizzesService.createQuiz(
      dto,
      req.user.id,
      getRequestInfo(req),
    );
  }

  @Get()
  @RequirePermissions('quiz.read')
  @RateLimit({ points: 60, duration: 60 })
  @ApiOperation({ summary: 'List quizzes accessible to the caller' })
  findAll(@Req() req: AuthenticatedRequest) {
    return this.quizzesService.findAll(req.user.id);
  }

  @Get(':id')
  @RequirePermissions('quiz.read')
  @RateLimit({ points: 60, duration: 60 })
  @ApiOperation({ summary: 'Get a quiz' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.quizzesService.findOne(id, req.user.id);
  }

  @Patch(':id')
  @RequirePermissions('quiz.update')
  @RateLimit({ points: 30, duration: 60 })
  @ApiOperation({ summary: 'Update a draft quiz' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateQuizDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.quizzesService.updateQuiz(
      id,
      req.user.id,
      dto,
      getRequestInfo(req),
    );
  }

  @Post(':id/publish')
  @RequirePermissions('quiz.publish')
  @RateLimit({ points: 10, duration: 60 })
  @ApiOperation({ summary: 'Publish a draft quiz' })
  publishQuiz(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PublishQuizDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.quizzesService.publishQuiz(
      id,
      req.user.id,
      dto.publicationNote,
      getRequestInfo(req),
    );
  }

  @Post(':id/close')
  @RequirePermissions('quiz.close')
  @RateLimit({ points: 10, duration: 60 })
  @ApiOperation({ summary: 'Close a published quiz' })
  closeQuiz(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.quizzesService.closeQuiz(
      id,
      req.user.id,
      getRequestInfo(req),
    );
  }

  // --- Question bank ---

  @Get(':id/question-bank')
  @RequirePermissions('quiz.question.read')
  @RateLimit({ points: 30, duration: 60 })
  @ApiOperation({ summary: 'List questions in the quiz question bank' })
  listQuestionBank(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.quizzesService.listQuestions(id, req.user.id);
  }

  @Post(':id/question-bank')
  @RequirePermissions('quiz.question.create')
  @RateLimit({ points: 30, duration: 60 })
  @ApiOperation({ summary: 'Create a question in the quiz question bank' })
  createQuestion(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CreateQuestionDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.quizzesService.createQuestion(
      id,
      dto,
      req.user.id,
      getRequestInfo(req),
    );
  }

  @Patch(':id/question-bank/:questionId')
  @RequirePermissions('quiz.question.update')
  @RateLimit({ points: 30, duration: 60 })
  @ApiOperation({ summary: 'Update a question in the quiz question bank' })
  updateQuestion(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @Body() dto: UpdateQuestionDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.quizzesService.updateQuestion(
      id,
      questionId,
      dto,
      req.user.id,
      getRequestInfo(req),
    );
  }

  @Delete(':id/question-bank/:questionId')
  @RequirePermissions('quiz.question.delete')
  @RateLimit({ points: 30, duration: 60 })
  @ApiOperation({ summary: 'Delete a question from the quiz question bank' })
  deleteQuestion(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.quizzesService.deleteQuestion(
      id,
      questionId,
      req.user.id,
      getRequestInfo(req),
    );
  }

  // --- Quiz question mapping ---

  @Get(':id/questions')
  @RequirePermissions('quiz.question.read')
  @RateLimit({ points: 60, duration: 60 })
  @ApiOperation({ summary: 'List questions mapped to a quiz' })
  getQuestions(
    @Param('id', ParseUUIDPipe) quizId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.quizzesService.getQuizQuestions(quizId, req.user.id);
  }

  @Post(':id/questions')
  @RequirePermissions('quiz.question.create')
  @RateLimit({ points: 30, duration: 60 })
  @ApiOperation({ summary: 'Add questions to a draft quiz' })
  addQuestions(
    @Param('id', ParseUUIDPipe) quizId: string,
    @Body() dto: AddQuestionsToQuizDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.quizzesService.addQuestionsToQuiz(
      quizId,
      dto,
      req.user.id,
      getRequestInfo(req),
    );
  }

  @Delete(':id/questions/:questionId')
  @RequirePermissions('quiz.question.delete')
  @RateLimit({ points: 30, duration: 60 })
  @ApiOperation({ summary: 'Remove a question from a draft quiz' })
  removeQuestion(
    @Param('id', ParseUUIDPipe) quizId: string,
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.quizzesService.removeQuestionFromQuiz(
      quizId,
      questionId,
      req.user.id,
      getRequestInfo(req),
    );
  }

  // --- Student availability/attempts ---

  @Get(':id/availability')
  @RequirePermissions('quiz.attempt.start')
  @RateLimit({ points: 30, duration: 60 })
  @ApiOperation({ summary: 'Check quiz availability for the student' })
  checkQuizAvailability(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.quizzesService.checkQuizAvailability(id, req.user.id);
  }

  @Post(':id/attempts')
  @RequirePermissions('quiz.attempt.start')
  @RateLimit({ points: 5, duration: 60 })
  @ApiOperation({ summary: 'Start or resume a quiz attempt' })
  startAttempt(
    @Param('id', ParseUUIDPipe) quizId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.quizzesService.startAttempt(quizId, req.user.id);
  }

  @Put('attempts/:attemptId/answers')
  @RequirePermissions('quiz.attempt.submit')
  @RateLimit({ points: 60, duration: 60 })
  @ApiOperation({ summary: 'Save an answer for an in-progress attempt' })
  saveAnswer(
    @Param('attemptId', ParseUUIDPipe) attemptId: string,
    @Body() dto: SaveQuizAnswerDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.quizzesService.saveAttemptAnswer(
      attemptId,
      req.user.id,
      dto,
    );
  }

  @Post('attempts/:attemptId/submit')
  @RequirePermissions('quiz.attempt.submit')
  @RateLimit({ points: 5, duration: 60 })
  @ApiOperation({ summary: 'Submit a quiz attempt' })
  submitAttempt(
    @Param('attemptId', ParseUUIDPipe) attemptId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.quizzesService.submitAttempt(
      attemptId,
      req.user.id,
      getRequestInfo(req),
    );
  }

  // --- Grading and results ---

  @Post('attempts/:attemptId/grade-objective')
  @RequirePermissions('quiz.result.grade')
  @RateLimit({ points: 30, duration: 60 })
  @ApiOperation({ summary: 'Grade objective answers of an attempt' })
  gradeObjective(
    @Param('attemptId', ParseUUIDPipe) attemptId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.quizzesService.gradeObjectiveAnswers(
      attemptId,
      req.user.id,
      getRequestInfo(req),
    );
  }

  @Post('answers/:answerId/grade')
  @RequirePermissions('quiz.result.grade')
  @RateLimit({ points: 30, duration: 60 })
  @ApiOperation({ summary: 'Grade or regrade a manually graded answer' })
  gradeEssay(
    @Param('answerId', ParseUUIDPipe) answerId: string,
    @Body() dto: GradeEssayAnswerDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.quizzesService.gradeEssayAnswer(
      answerId,
      req.user.id,
      dto,
      getRequestInfo(req),
    );
  }

  @Post('attempts/:attemptId/publish-result')
  @RequirePermissions('quiz.result.publish')
  @RateLimit({ points: 30, duration: 60 })
  @ApiOperation({ summary: 'Publish a graded attempt result' })
  publishResult(
    @Param('attemptId', ParseUUIDPipe) attemptId: string,
    @Body() dto: PublishQuizResultDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.quizzesService.publishAttemptResult(
      attemptId,
      req.user.id,
      dto.publicationNote,
      getRequestInfo(req),
    );
  }

  @Post(':quizId/publish-all-results')
  @RequirePermissions('quiz.result.publish')
  @RateLimit({ points: 10, duration: 60 })
  @ApiOperation({ summary: 'Publish all graded results for a quiz' })
  publishAllResults(
    @Param('quizId', ParseUUIDPipe) quizId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.quizzesService.publishAllCompletedResults(
      quizId,
      req.user.id,
      getRequestInfo(req),
    );
  }

  @Get('attempts/:attemptId/my-result')
  @RequirePermissions('quiz.result.read')
  @RateLimit({ points: 30, duration: 60 })
  @ApiOperation({ summary: 'View own published quiz result' })
  getMyResult(
    @Param('attemptId', ParseUUIDPipe) attemptId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.quizzesService.getStudentResult(
      attemptId,
      req.user.id,
    );
  }

  @Get('attempts/:attemptId/review')
  @RequirePermissions('quiz.result.read')
  @RateLimit({ points: 30, duration: 60 })
  @ApiOperation({ summary: 'Review own published attempt' })
  reviewAttempt(
    @Param('attemptId', ParseUUIDPipe) attemptId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.quizzesService.reviewStudentAttempt(
      attemptId,
      req.user.id,
    );
  }

  @Get(':quizId/attempts')
  @RequirePermissions('quiz.attempt.read')
  @RateLimit({ points: 60, duration: 60 })
  @ApiOperation({ summary: 'List attempts for a quiz' })
  getQuizAttempts(
    @Param('quizId', ParseUUIDPipe) quizId: string,
    @Query() query: QueryQuizAttemptsDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.quizzesService.getQuizAttempts(
      quizId,
      req.user.id,
      query,
    );
  }
}
