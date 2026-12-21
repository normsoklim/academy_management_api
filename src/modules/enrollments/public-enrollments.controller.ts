import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';

import { EnrollmentsService } from './enrollments.service.js';
import { CreateGuestEnrollmentDto } from './dto/create-guest-enrollment.dto.js';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { RateLimitGuard } from '../../common/guards/rate-limit.guard.js';
import { Public } from '../../common/decorators/public.decorator.js';
import { RateLimit } from '../../common/decorators/rate-limit.decorator.js';
import { getRequestInfo } from '../../common/request-info.js';
import { ResponseMessage } from '../../common/decorators/response-message.decorator.js';

@ApiTags('Public Enrollments')
@Controller('public/enrollments')
export class PublicEnrollmentsController {
  constructor(private readonly enrollmentsService: EnrollmentsService) {}

  @Post()
  @Public()
  @UseGuards(JwtAuthGuard, RateLimitGuard)
  @RateLimit({ points: 5, duration: 300 }) // 5 requests per 5 minutes
  @ResponseMessage('Guest enrollment submitted successfully.')
  @ApiOperation({
    summary: 'Submit a guest enrollment (no account required)',
    description:
      'Creates a pending enrollment for a visitor without an authenticated account. The backend validates the batch, registration deadline, capacity, and existing registration, then recalculates the discount using the promotion engine.',
  })
  @ApiResponse({ status: 201, description: 'Guest enrollment created successfully' })
  @ApiResponse({ status: 400, description: 'Invalid batch, enrollment window closed, or invalid input' })
  @ApiResponse({ status: 404, description: 'Batch or course not found' })
  @ApiResponse({ status: 409, description: 'Batch full or duplicate enrollment' })
  @ApiResponse({ status: 429, description: 'Too many requests' })
  createGuest(
    @Body() dto: CreateGuestEnrollmentDto,
    @Req() request: Request,
  ) {
    return this.enrollmentsService.createGuest(
      dto,
      getRequestInfo(request),
    );
  }

  @Get(':reference')
  @Public()
  @UseGuards(JwtAuthGuard, RateLimitGuard)
  @RateLimit({ points: 10, duration: 60 }) // 10 requests per minute
  @ResponseMessage('Enrollment status retrieved successfully.')
  @ApiOperation({
    summary: 'Check enrollment status by public reference',
    description:
      'Returns the enrollment status using a secure, unguessable reference. Does not expose sequential database IDs or private student information.',
  })
  @ApiResponse({ status: 200, description: 'Enrollment status found' })
  @ApiResponse({ status: 404, description: 'Enrollment not found' })
  @ApiResponse({ status: 429, description: 'Too many requests' })
  async getStatus(
    @Param('reference') reference: string,
  ) {
    const enrollment = await this.enrollmentsService.findByPublicReference(
      reference,
    );

    if (!enrollment) {
      throw new Error('Enrollment not found');
    }

    // Return only safe, public-facing information. Never expose private
    // student details, pricing breakdown, or internal IDs.
    return {
      reference: enrollment.publicReference,
      enrollmentNumber: enrollment.enrollmentNumber,
      status: enrollment.status,
      batchId: enrollment.batchId,
      createdAt: enrollment.createdAt,
    };
  }
}
