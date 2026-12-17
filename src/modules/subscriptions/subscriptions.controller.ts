import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Request } from 'express';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../permissions/guards/permissions.guard.js';
import { RequirePermissions } from '../permissions/decorators/require-permissions.decorator.js';
import { ResponseMessage } from '../../common/decorators/response-message.decorator.js';
import { getRequestInfo } from '../../common/request-info.js';

import { SubscriptionsService } from './subscriptions.service.js';
import { SubscribeDto } from './dto/subscribe.dto.js';
import { QuerySubscriptionDto } from './dto/query-subscription.dto.js';
import { CancelSubscriptionDto } from './dto/cancel-subscription.dto.js';
import { RetryBillingDto } from './dto/retry-billing.dto.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
  };
}

@ApiTags('Subscriptions')
@ApiBearerAuth()
@Controller('subscriptions')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class SubscriptionsController {
  constructor(
    private readonly subscriptionsService: SubscriptionsService,
  ) {}

  @Post('subscribe')
  @RequirePermissions('subscriptions.create')
  @ResponseMessage('Subscription created successfully.')
  @ApiOperation({
    summary: 'Subscribe the authenticated student to a plan',
  })
  @ApiResponse({
    status: 201,
    description: 'Pending subscription, billing cycle and invoice created',
  })
  @ApiResponse({
    status: 409,
    description: 'Student already has a pending or active subscription',
  })
  subscribe(
    @Body() dto: SubscribeDto,
    @Req() request: AuthenticatedRequest,
  ) {
    // Self-service always resolves the student from the authenticated user,
    // regardless of any studentId value supplied by the client.
    return this.subscriptionsService.subscribeForUser(
      request.user.id,
      { planId: dto.planId, notes: dto.notes },
      getRequestInfo(request),
    );
  }

  @Post('admin/subscribe')
  @RequirePermissions('subscriptions.create')
  @ResponseMessage('Subscription created successfully.')
  @ApiOperation({
    summary: 'Subscribe a student to a plan on their behalf',
  })
  @ApiResponse({
    status: 201,
    description: 'Pending subscription, billing cycle and invoice created',
  })
  @ApiResponse({
    status: 403,
    description: 'Caller does not have an ALL data scope',
  })
  adminSubscribe(
    @Body() dto: SubscribeDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.subscriptionsService.subscribeForUser(
      request.user.id,
      dto,
      getRequestInfo(request),
    );
  }

  @Get()
  @RequirePermissions('subscriptions.read')
  @ResponseMessage('Subscriptions retrieved successfully.')
  @ApiOperation({
    summary: 'List subscriptions within the caller data scope',
  })
  @ApiResponse({ status: 200, description: 'List of subscriptions' })
  findAll(
    @Query() query: QuerySubscriptionDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.subscriptionsService.findAll(query, request.user.id);
  }

  @Get(':id')
  @RequirePermissions('subscriptions.read')
  @ResponseMessage('Subscription retrieved successfully.')
  @ApiOperation({
    summary: 'Get a subscription within the caller data scope',
  })
  @ApiResponse({ status: 200, description: 'Subscription found' })
  @ApiResponse({ status: 404, description: 'Subscription not found' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.subscriptionsService.findOne(id, request.user.id);
  }

  @Get(':id/billing-cycles')
  @RequirePermissions('subscriptions.read')
  @ResponseMessage('Billing cycles retrieved successfully.')
  @ApiOperation({ summary: 'List billing cycles for a subscription' })
  @ApiResponse({ status: 200, description: 'List of billing cycles' })
  findBillingCycles(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.subscriptionsService.findBillingCycles(
      id,
      request.user.id,
    );
  }

  @Patch(':id/cancel')
  @RequirePermissions('subscriptions.cancel')
  @ResponseMessage('Subscription cancelled successfully.')
  @ApiOperation({
    summary: 'Cancel a subscription immediately or at period end',
  })
  @ApiResponse({ status: 200, description: 'Subscription cancelled' })
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelSubscriptionDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.subscriptionsService.cancel(
      id,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Post(':id/retry-payment')
  @RequirePermissions('subscriptions.retry_payment')
  @ResponseMessage('Payment retry prepared successfully.')
  @ApiOperation({
    summary: 'Prepare the outstanding invoice for another payment attempt',
  })
  @ApiResponse({
    status: 201,
    description: 'Billing cycle and invoice ready for payment retry',
  })
  retryPayment(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RetryBillingDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.subscriptionsService.retryPayment(
      id,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch(':id/pause')
  @RequirePermissions('subscriptions.manage')
  @ResponseMessage('Subscription paused successfully.')
  @ApiOperation({ summary: 'Pause an active subscription' })
  @ApiResponse({ status: 200, description: 'Subscription paused' })
  pause(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.subscriptionsService.pause(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch(':id/resume')
  @RequirePermissions('subscriptions.manage')
  @ResponseMessage('Subscription resumed successfully.')
  @ApiOperation({ summary: 'Resume a paused subscription' })
  @ApiResponse({ status: 200, description: 'Subscription resumed' })
  resume(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.subscriptionsService.resume(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }
}
