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

import { MembershipPlansService } from './membership-plans.service.js';
import { CreateMembershipPlanDto } from './dto/create-membership-plan.dto.js';
import { UpdateMembershipPlanDto } from './dto/update-membership-plan.dto.js';
import { QueryMembershipPlanDto } from './dto/query-membership-plan.dto.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
  };
}

@ApiTags('Membership Plans')
@ApiBearerAuth()
@Controller('membership-plans')
export class MembershipPlansController {
  constructor(
    private readonly plansService: MembershipPlansService,
  ) {}

  @Get()
  @ResponseMessage('Membership plans retrieved successfully.')
  @ApiOperation({ summary: 'List active public membership plans' })
  @ApiResponse({ status: 200, description: 'List of membership plans' })
  findAll(@Query() query: QueryMembershipPlanDto) {
    // Public callers only ever see active, public plans.
    return this.plansService.findAll({
      publicOnly: true,
      search: query.search,
    });
  }

  @Get('manage')
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('membership_plans.read')
  @ResponseMessage('Membership plans retrieved successfully.')
  @ApiOperation({ summary: 'List all active membership plans for staff' })
  @ApiResponse({ status: 200, description: 'List of membership plans' })
  findAllForManagement(@Query() query: QueryMembershipPlanDto) {
    return this.plansService.findAll({
      publicOnly: false,
      search: query.search,
    });
  }

  @Get(':id')
  @ResponseMessage('Membership plan retrieved successfully.')
  @ApiOperation({ summary: 'Get an active public membership plan' })
  @ApiResponse({ status: 200, description: 'Membership plan found' })
  @ApiResponse({ status: 404, description: 'Membership plan not found' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.plansService.findOne(id, true);
  }

  @Post()
  @UseGuards(JwtAuthGuard, PermissionsGuard)
  @RequirePermissions('membership_plans.create')
  @ResponseMessage('Membership plan created successfully.')
  @ApiOperation({ summary: 'Create a membership plan' })
  @ApiResponse({ status: 201, description: 'Membership plan created' })
  @ApiResponse({ status: 409, description: 'Plan code or name already exists' })
  create(
    @Body() dto: CreateMembershipPlanDto,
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
  @RequirePermissions('membership_plans.update')
  @ResponseMessage('Membership plan updated successfully.')
  @ApiOperation({ summary: 'Update a membership plan' })
  @ApiResponse({ status: 200, description: 'Membership plan updated' })
  @ApiResponse({ status: 404, description: 'Membership plan not found' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateMembershipPlanDto,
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
  @RequirePermissions('membership_plans.update')
  @ResponseMessage('Membership plan deactivated successfully.')
  @ApiOperation({ summary: 'Deactivate a membership plan' })
  @ApiResponse({ status: 200, description: 'Membership plan deactivated' })
  @ApiResponse({ status: 404, description: 'Membership plan not found' })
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
