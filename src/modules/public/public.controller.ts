import {
  Controller,
  Get,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';

import { PublicService } from './public.service.js';
import { PublicCourseQueryDto } from './dto/public-course-query.dto.js';
import { PublicBatchQueryDto } from './dto/public-batch-query.dto.js';

import { Public } from '../../common/decorators/public.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RateLimit } from '../../common/decorators/rate-limit.decorator.js';
import { RateLimitGuard } from '../../common/guards/rate-limit.guard.js';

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
  constructor(private readonly publicService: PublicService) {}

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
}
