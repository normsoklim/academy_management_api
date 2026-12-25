import {
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';

import { JwtAuthGuard } from '../../../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../../../permissions/guards/permissions.guard.js';
import { RequirePermissions } from '../../../permissions/decorators/require-permissions.decorator.js';
import { RateLimitGuard } from '../../../../common/guards/rate-limit.guard.js';
import { RateLimit } from '../../../../common/decorators/rate-limit.decorator.js';
import { getRequestInfo } from '../../../../common/request-info.js';

import { QuizAnalyticsService } from './quiz-analytics.service.js';
import {
  QuizAnalyticsAttemptsQueryDto,
  QuizCourseAnalyticsQueryDto,
  QuizQuestionAnalyticsQueryDto,
  QuizStudentAnalyticsQueryDto,
} from './dto/query-quiz-analytics.dto.js';
import {
  ExportCourseAnalyticsDto,
  ExportQuizAnalyticsQueryDto,
} from './dto/export-quiz-analytics.dto.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email?: string;
  };
}

@ApiTags('Quiz Analytics')
@ApiBearerAuth()
@Controller('quizzes')
@UseGuards(JwtAuthGuard, PermissionsGuard, RateLimitGuard)
export class QuizAnalyticsController {
  constructor(private readonly analyticsService: QuizAnalyticsService) {}

  @Get('analytics/course/:courseId')
  @RequirePermissions('quiz.analytics.course.read')
  @RateLimit({ points: 30, duration: 60 })
  @ApiOperation({ summary: 'Get course quiz analytics' })
  getCourseAnalytics(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Query() query: QuizCourseAnalyticsQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.analyticsService.getCourseAnalytics(
      courseId,
      req.user.id,
      query,
      getRequestInfo(req),
    );
  }

  @Get('analytics/course/:courseId/export')
  @RequirePermissions('quiz.analytics.export')
  @RateLimit({ points: 5, duration: 60 })
  @ApiOperation({ summary: 'Export course quiz analytics' })
  exportCourseAnalytics(
    @Param('courseId', ParseUUIDPipe) courseId: string,
    @Query() query: ExportCourseAnalyticsDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.analyticsService.exportCourseAnalytics(
      courseId,
      req.user.id,
      query,
      getRequestInfo(req),
    );
  }

  @Get(':quizId/analytics/overview')
  @RequirePermissions('quiz.analytics.read')
  @RateLimit({ points: 30, duration: 60 })
  @ApiOperation({ summary: 'Get quiz analytics overview' })
  getOverview(
    @Param('quizId', ParseUUIDPipe) quizId: string,
    @Query() query: QuizCourseAnalyticsQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.analyticsService.getOverview(
      quizId,
      req.user.id,
      query,
      getRequestInfo(req),
    );
  }

  @Get(':quizId/analytics/students')
  @RequirePermissions('quiz.analytics.student.read')
  @RateLimit({ points: 30, duration: 60 })
  @ApiOperation({ summary: 'Get per-student quiz performance' })
  getStudentPerformance(
    @Param('quizId', ParseUUIDPipe) quizId: string,
    @Query() query: QuizStudentAnalyticsQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.analyticsService.getStudentPerformance(
      quizId,
      req.user.id,
      query,
      getRequestInfo(req),
    );
  }

  @Get(':quizId/analytics/questions')
  @RequirePermissions('quiz.analytics.question.read')
  @RateLimit({ points: 30, duration: 60 })
  @ApiOperation({ summary: 'Get quiz question analytics' })
  getQuestionAnalytics(
    @Param('quizId', ParseUUIDPipe) quizId: string,
    @Query() query: QuizQuestionAnalyticsQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.analyticsService.getQuestionAnalytics(
      quizId,
      req.user.id,
      query,
      getRequestInfo(req),
    );
  }

  @Get(':quizId/analytics/attempts')
  @RequirePermissions('quiz.analytics.read')
  @RateLimit({ points: 30, duration: 60 })
  @ApiOperation({ summary: 'Get paginated quiz attempt analytics' })
  getAttempts(
    @Param('quizId', ParseUUIDPipe) quizId: string,
    @Query() query: QuizAnalyticsAttemptsQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.analyticsService.getAttempts(
      quizId,
      req.user.id,
      query,
      getRequestInfo(req),
    );
  }

  @Get(':quizId/analytics/export')
  @RequirePermissions('quiz.analytics.export')
  @RateLimit({ points: 5, duration: 60 })
  @ApiOperation({ summary: 'Export quiz analytics as CSV or XLSX' })
  exportQuizAnalytics(
    @Param('quizId', ParseUUIDPipe) quizId: string,
    @Query() query: ExportQuizAnalyticsQueryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.analyticsService.exportQuizAnalytics(
      quizId,
      req.user.id,
      query,
      getRequestInfo(req),
    );
  }
}
