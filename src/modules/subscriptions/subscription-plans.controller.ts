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

import { SubscriptionPlansService } from './subscription-plans.service.js';
import { CreateSubscriptionPlanDto } from './dto/create-subscription-plan.dto.js';
import { UpdateSubscriptionPlanDto } from './dto/update-subscription-plan.dto.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
  };
}

@ApiTags('Subscription Plans')
@ApiBearerAuth()
@Controller('subscription-plans')
export class SubscriptionPlansController {
  constructor(
    private readonly plansService: SubscriptionPlansService,
  ) {}

  @Get()
  @ResponseMessage('Subscription plans retrieved successfully.')
  @ApiOperation({ summary: 'List active public subscription plans' })
  @ApiResponse({ status: 200, description: 'List of subscription plans' })
  findAll(@Query('search') search?: string) {
    // Public callers only ever see active, public plans.
    return this.plansService.findAll({ publicOnly: true, search });
  }

  @Get('manage')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('subscription_plans.read')
  @ResponseMessage('Subscription plans retrieved successfully.')
  @ApiOperation({ summary: 'List all active subscription plans for staff' })
  @ApiResponse({ status: 200, description: 'List of subscription plans' })
  findAllForManagement(@Query('search') search?: string) {
    return this.plansService.findAll({ publicOnly: false, search });
  }

  @Get(':id')
  @ResponseMessage('Subscription plan retrieved successfully.')
  @ApiOperation({ summary: 'Get an active public subscription plan' })
  @ApiResponse({ status: 200, description: 'Subscription plan found' })
  @ApiResponse({ status: 404, description: 'Subscription plan not found' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.plansService.findOne(id, true);
  }

  @Post()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('subscription_plans.create')
  @ResponseMessage('Subscription plan created successfully.')
  @ApiOperation({ summary: 'Create a subscription plan' })
  @ApiResponse({ status: 201, description: 'Subscription plan created' })
  @ApiResponse({ status: 409, description: 'Plan code already exists' })
  create(
    @Body() dto: CreateSubscriptionPlanDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.plansService.create(
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('subscription_plans.update')
  @ResponseMessage('Subscription plan updated successfully.')
  @ApiOperation({ summary: 'Update a subscription plan' })
  @ApiResponse({ status: 200, description: 'Subscription plan updated' })
  @ApiResponse({ status: 404, description: 'Subscription plan not found' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSubscriptionPlanDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.plansService.update(
      id,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch(':id/deactivate')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('subscription_plans.update')
  @ResponseMessage('Subscription plan deactivated successfully.')
  @ApiOperation({ summary: 'Deactivate a subscription plan' })
  @ApiResponse({ status: 200, description: 'Subscription plan deactivated' })
  @ApiResponse({ status: 404, description: 'Subscription plan not found' })
  deactivate(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.plansService.deactivate(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }
}
