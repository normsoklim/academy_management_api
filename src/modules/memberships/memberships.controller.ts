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

import { MembershipsService } from './memberships.service.js';
import { PurchaseMembershipDto } from './dto/purchase-membership.dto.js';
import { AdminPurchaseMembershipDto } from './dto/admin-purchase-membership.dto.js';
import { QueryMembershipDto } from './dto/query-membership.dto.js';
import { CancelMembershipDto } from './dto/cancel-membership.dto.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
  };
}

@ApiTags('Memberships')
@ApiBearerAuth()
@Controller('memberships')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class MembershipsController {
  constructor(
    private readonly membershipsService: MembershipsService,
  ) {}

  @Post('purchase')
  @RequirePermissions('memberships.purchase')
  @ResponseMessage('Membership created successfully.')
  @ApiOperation({
    summary: 'Purchase a membership for the authenticated student',
  })
  @ApiResponse({
    status: 201,
    description: 'Pending membership and invoice created',
  })
  @ApiResponse({
    status: 409,
    description: 'Student already has a pending or active membership',
  })
  purchase(
    @Body() dto: PurchaseMembershipDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.membershipsService.purchaseForUser(
      request.user.id,
      dto,
      getRequestInfo(request),
    );
  }

  @Post('admin/purchase')
  @RequirePermissions('memberships.purchase')
  @ResponseMessage('Membership created successfully.')
  @ApiOperation({
    summary: 'Purchase a membership on behalf of a student',
  })
  @ApiResponse({
    status: 201,
    description: 'Pending membership and invoice created',
  })
  @ApiResponse({
    status: 403,
    description: 'Caller does not have an ALL data scope',
  })
  adminPurchase(
    @Body() dto: AdminPurchaseMembershipDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.membershipsService.purchaseForStudent(
      request.user.id,
      dto,
      getRequestInfo(request),
    );
  }

  @Get()
  @RequirePermissions('memberships.read')
  @ResponseMessage('Memberships retrieved successfully.')
  @ApiOperation({ summary: 'List memberships within the caller data scope' })
  @ApiResponse({ status: 200, description: 'List of memberships' })
  findAll(
    @Query() query: QueryMembershipDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.membershipsService.findAll(query, request.user.id);
  }

  @Get(':id')
  @RequirePermissions('memberships.read')
  @ResponseMessage('Membership retrieved successfully.')
  @ApiOperation({ summary: 'Get a membership within the caller data scope' })
  @ApiResponse({ status: 200, description: 'Membership found' })
  @ApiResponse({ status: 404, description: 'Membership not found' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.membershipsService.findOne(id, request.user.id);
  }

  @Patch(':id/cancel')
  @RequirePermissions('memberships.cancel')
  @ResponseMessage('Membership cancelled successfully.')
  @ApiOperation({ summary: 'Cancel a pending or active membership' })
  @ApiResponse({ status: 200, description: 'Membership cancelled' })
  @ApiResponse({
    status: 400,
    description: 'Membership cannot be cancelled from its current status',
  })
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelMembershipDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.membershipsService.cancel(
      id,
      dto.reason,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Post(':id/renew')
  @RequirePermissions('memberships.renew')
  @ResponseMessage('Membership renewal created successfully.')
  @ApiOperation({
    summary: 'Create a new pending membership to renew an active or expired one',
  })
  @ApiResponse({
    status: 201,
    description: 'Renewal membership and invoice created',
  })
  @ApiResponse({
    status: 400,
    description: 'Membership cannot be renewed from its current status',
  })
  renew(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.membershipsService.renew(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }
}
