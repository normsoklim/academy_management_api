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
import { RequestGuestVerificationDto } from './dto/request-guest-verification.dto.js';
import { ConfirmGuestVerificationDto } from './dto/confirm-guest-verification.dto.js';
import { GuestPaymentDto } from './dto/guest-payment.dto.js';
import { GuestEnrollmentService } from './services/guest-enrollment.service.js';
import { GuestVerificationService } from './services/guest-verification.service.js';
import { GuestPaymentService } from './services/guest-payment.service.js';

import { Public } from '../../common/decorators/public.decorator.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RateLimit } from '../../common/decorators/rate-limit.decorator.js';
import { RateLimitGuard } from '../../common/guards/rate-limit.guard.js';
import { GuestEnrollmentGuard } from './guards/guest-enrollment.guard.js';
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
    private readonly guestVerificationService: GuestVerificationService,
    private readonly guestPaymentService: GuestPaymentService,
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

  @Post('guest-enrollments/verify/request')
  @RateLimit({ points: 5, duration: 300 })
  @ResponseMessage('Verification code sent.')
  async requestGuestVerification(
    @Body() dto: RequestGuestVerificationDto,
  ) {
    await this.guestVerificationService.requestVerification(dto.email);
    return {
      message:
        'If a pending registration exists for this email, a verification code has been sent.',
    };
  }

  @Post('guest-enrollments/verify/confirm')
  @RateLimit({ points: 10, duration: 300 })
  @ResponseMessage('Guest verified successfully.')
  async confirmGuestVerification(
    @Body() dto: ConfirmGuestVerificationDto,
  ) {
    return this.guestVerificationService.verifyAndIssueToken(
      dto.email,
      dto.otp,
      dto.guestReference,
    );
  }

  @Get('guest-enrollments/me')
  @UseGuards(GuestEnrollmentGuard)
  @RateLimit({ points: 30, duration: 60 })
  @ResponseMessage('Guest registration retrieved successfully.')
  async getGuestRegistration(@Req() request: Request & { guest?: { enrollmentId: string } }) {
    const enrollmentId = request.guest?.enrollmentId;

    if (!enrollmentId) {
      throw new Error('Guest enrollment not found.');
    }

    const enrollment =
      await this.guestEnrollmentService.getEnrollmentForGuest(enrollmentId);

    return enrollment;
  }

  @Post('guest-enrollments/payment')
  @UseGuards(GuestEnrollmentGuard)
  @RateLimit({ points: 5, duration: 300 })
  @ResponseMessage('Payment initiated successfully.')
  async initiateGuestPayment(
    @Body() dto: GuestPaymentDto,
    @Req() request: Request & { guest?: { enrollmentId: string } },
  ) {
    const enrollmentId = request.guest?.enrollmentId;

    if (!enrollmentId) {
      throw new Error('Guest enrollment not found.');
    }

    return this.guestPaymentService.initiate(
      enrollmentId,
      dto.provider,
      getRequestInfo(request),
    );
  }

  @Get('guest-enrollments/payment/status')
  @UseGuards(GuestEnrollmentGuard)
  @RateLimit({ points: 30, duration: 60 })
  @ResponseMessage('Payment status retrieved successfully.')
  async getGuestPaymentStatus(
    @Req() request: Request & { guest?: { enrollmentId: string } },
  ) {
    const enrollmentId = request.guest?.enrollmentId;

    if (!enrollmentId) {
      throw new Error('Guest enrollment not found.');
    }

    return this.guestPaymentService.getPaymentStatus(enrollmentId);
  }
}
