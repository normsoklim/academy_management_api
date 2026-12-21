import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';

import { PublicService } from './public.service.js';
import { PublicCourseQueryDto } from './dto/public-course-query.dto.js';
import { PublicBatchQueryDto } from './dto/public-batch-query.dto.js';
import { GuestEnrollmentDto } from './dto/guest-enrollment.dto.js';
import { GuestEnrollmentService } from './services/guest-enrollment.service.js';

import { Public } from '../../common/decorators/public.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RateLimit } from '../../common/decorators/rate-limit.decorator.js';
import { RateLimitGuard } from '../../common/guards/rate-limit.guard.js';
import { getRequestInfo } from '../../common/request-info.js';
import { ResponseMessage } from '../../common/decorators/response-message.decorator.js';

/**
 * Public course catalog API.
 *
 * All routes are marked `@Public()` so visitors can browse without logging in.
 * `@Public()` bypasses only the JWT authentication requirement: rate limiting,
 * input validation, logging, and exception handling still apply.
 */
@Controller('public')
@Public()
export class PublicController {
  constructor(
    private readonly publicService: PublicService,
    private readonly guestEnrollmentService: GuestEnrollmentService,
  ) {}

  @Get('courses')
  @UseGuards(JwtAuthGuard, RateLimitGuard)
  @RateLimit({ points: 60, duration: 60 })
  getCourses(@Query() query: PublicCourseQueryDto) {
    return this.publicService.getCourses(query);
  }

  @Get('courses/:slug')
  @UseGuards(JwtAuthGuard, RateLimitGuard)
  @RateLimit({ points: 60, duration: 60 })
  getCourseBySlug(@Param('slug') slug: string) {
    return this.publicService.getCourseBySlug(slug);
  }

  @Get('courses/:slug/batches')
  @UseGuards(JwtAuthGuard, RateLimitGuard)
  @RateLimit({ points: 60, duration: 60 })
  getCourseBatches(
    @Param('slug') slug: string,
    @Query() query: PublicBatchQueryDto,
  ) {
    return this.publicService.getCourseBatches(slug, query);
  }

  @Post('enrollments/guest')
  @UseGuards(JwtAuthGuard, RateLimitGuard)
  @RateLimit({ points: 5, duration: 300 })
  @ResponseMessage('Guest enrollment submitted successfully.')
  async createGuestEnrollment(
    @Body() dto: GuestEnrollmentDto,
    @Req() request: Request,
  ) {
    return this.guestEnrollmentService.createGuestEnrollment(
      dto,
      getRequestInfo(request),
    );
  }
}
