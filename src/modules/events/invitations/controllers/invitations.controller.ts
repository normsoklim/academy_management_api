import {
  BadRequestException,
  Body,
  Controller,
  Delete,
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

import { InvitationsService } from '../services/invitations.service.js';
import { CreateEventInvitationDto } from '../dto/create-event-invitation.dto.js';
import { BulkInvitationDto } from '../dto/bulk-invitation.dto.js';
import { QueryInvitationDto } from '../dto/query-invitation.dto.js';
import { RespondInvitationDto } from '../dto/respond-invitation.dto.js';

import { JwtAuthGuard } from '../../../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../../../permissions/guards/permissions.guard.js';
import { RequirePermissions } from '../../../permissions/decorators/require-permissions.decorator.js';

import { ResponseMessage } from '../../../../common/decorators/response-message.decorator.js';
import { getRequestInfo } from '../../../../common/request-info.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
    roles?: string[];
  };
}

@ApiTags('Event Invitations')
@ApiBearerAuth()
@Controller('events/:eventId/invitations')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class InvitationsController {
  constructor(private readonly invitationsService: InvitationsService) {}

  @Post()
  @RequirePermissions('events.invitations.create')
  @ResponseMessage('Invitation created successfully.')
  @ApiOperation({ summary: 'Create an event invitation' })
  @ApiResponse({ status: 201, description: 'Invitation created' })
  @ApiResponse({ status: 400, description: 'Invitation already exists' })
  @ApiResponse({ status: 404, description: 'Event or user not found' })
  create(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: CreateEventInvitationDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.invitationsService.create(
      { ...dto, eventId },
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Post('bulk')
  @RequirePermissions('events.invitations.bulk_create')
  @ResponseMessage('Bulk invitations sent successfully.')
  @ApiOperation({ summary: 'Send bulk event invitations' })
  @ApiResponse({ status: 201, description: 'Bulk invitations processed' })
  @ApiResponse({ status: 404, description: 'Event not found' })
  bulkCreate(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: BulkInvitationDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.invitationsService.bulkCreate(
      eventId,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Get()
  @RequirePermissions('events.invitations.read')
  @ResponseMessage('Invitations retrieved successfully.')
  @ApiOperation({ summary: 'List event invitations' })
  @ApiResponse({ status: 200, description: 'List of invitations' })
  findAll(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Query() query: QueryInvitationDto,
  ) {
    return this.invitationsService.findAll(eventId, query);
  }

  @Get(':id')
  @RequirePermissions('events.invitations.read')
  @ResponseMessage('Invitation retrieved successfully.')
  @ApiOperation({ summary: 'Get an invitation by ID' })
  @ApiResponse({ status: 200, description: 'Invitation found' })
  @ApiResponse({ status: 404, description: 'Invitation not found' })
  findOne(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.invitationsService.findOne(id);
  }

  @Patch(':id')
  @RequirePermissions('events.invitations.update')
  @ResponseMessage('Invitation updated successfully.')
  @ApiOperation({ summary: 'Update an invitation' })
  @ApiResponse({ status: 200, description: 'Invitation updated' })
  @ApiResponse({ status: 404, description: 'Invitation not found' })
  update(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { expiresAt?: string },
    @Req() request: AuthenticatedRequest,
  ) {
    if (!body.expiresAt) {
      throw new BadRequestException('Expiration date is required.');
    }
    return this.invitationsService.updateExpiration(
      id,
      body.expiresAt,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Delete(':id')
  @RequirePermissions('events.invitations.revoke')
  @ResponseMessage('Invitation revoked successfully.')
  @ApiOperation({ summary: 'Revoke an invitation' })
  @ApiResponse({ status: 200, description: 'Invitation revoked' })
  @ApiResponse({ status: 400, description: 'Cannot revoke invitation' })
  @ApiResponse({ status: 404, description: 'Invitation not found' })
  revoke(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.invitationsService.revoke(id, request.user.id, getRequestInfo(request));
  }

  // Public-facing endpoints for invitation response (no eventId required)
  @Post('invitations/:id/accept')
  @ResponseMessage('Invitation accepted successfully.')
  @ApiOperation({ summary: 'Accept an invitation' })
  @ApiResponse({ status: 200, description: 'Invitation accepted' })
  @ApiResponse({ status: 400, description: 'Cannot accept invitation' })
  @ApiResponse({ status: 404, description: 'Invitation not found' })
  accept(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RespondInvitationDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.invitationsService.accept(id, dto, request.user.id);
  }

  @Post('invitations/:id/decline')
  @ResponseMessage('Invitation declined successfully.')
  @ApiOperation({ summary: 'Decline an invitation' })
  @ApiResponse({ status: 200, description: 'Invitation declined' })
  @ApiResponse({ status: 400, description: 'Cannot decline invitation' })
  @ApiResponse({ status: 404, description: 'Invitation not found' })
  decline(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RespondInvitationDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.invitationsService.decline(id, dto, request.user.id);
  }
}
