import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  ForbiddenException,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';

import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { QuizzesService } from './quizzes.service.js';

interface AuthenticatedRequest {
  user: {
    id: string;
    role?: string;
    [key: string]: unknown;
  };
}

@Controller('quizzes')
@UseGuards(JwtAuthGuard)
export class QuizzesController {
  constructor(
    private readonly quizzesService: QuizzesService,
  ) {}

  @Get()
  findAll() {
    return this.quizzesService.findAll();
  }

  @Get(':id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.quizzesService.findOne(id);
  }

  @Post('publish/:id')
  publish(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.quizzesService.publishQuiz(id, req.user.id);
  }

  @Post('close/:id')
  close(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.quizzesService.closeQuiz(id, req.user.id);
  }

  @Get(':id/questions')
  getQuestions(@Param('id', ParseUUIDPipe) quizId: string) {
    return this.quizzesService.getQuizQuestions(quizId);
  }

  @Post(':id/questions')
  addQuestions(
    @Param('id', ParseUUIDPipe) quizId: string,
    @Body() body: { questionIds: string[]; marksOverrides?: Record<string, number> },
    @Req() req: AuthenticatedRequest,
  ) {
    return this.quizzesService.addQuestionsToQuiz(
      quizId,
      body.questionIds,
      req.user.id,
      body.marksOverrides,
    );
  }

  @Delete(':id/questions/:questionId')
  removeQuestion(
    @Param('id', ParseUUIDPipe) quizId: string,
    @Param('questionId', ParseUUIDPipe) questionId: string,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.quizzesService.removeQuestionFromQuiz(
      quizId,
      questionId,
      req.user.id,
    );
  }
}
