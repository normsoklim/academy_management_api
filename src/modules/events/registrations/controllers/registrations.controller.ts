import {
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

import { RegistrationsService } from '../services/registrations.service.js';
import { CreateEventRegistrationDto } from '../dto/create-event-registration.dto.js';
import { GuestRegistrationDto } from '../dto/guest-registration.dto.js';
import { UpdateEventRegistrationDto } from '../dto/update-event-registration.dto.js';
import { QueryEventRegistrationDto } from '../dto/query-event-registration.dto.js';
import { ApproveRegistrationDto } from '../dto/approve-registration.dto.js';
import { RejectRegistrationDto } from '../dto/reject-registration.dto.js';
import { CancelRegistrationDto } from '../dto/cancel-registration.dto.js';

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

@ApiTags('Event Registrations')
@ApiBearerAuth()
@Controller('events')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class RegistrationsController {
  constructor(private readonly registrationsService: RegistrationsService) {}

  @Post(':eventId/register')
  @RequirePermissions('events.registrations.create')
  @ResponseMessage('Registration submitted successfully.')
  @ApiOperation({ summary: 'Register for an event (authenticated participant)' })
  @ApiResponse({ status: 201, description: 'Registration created' })
  @ApiResponse({ status: 400, description: 'Invalid registration' })
  @ApiResponse({ status: 409, description: 'Already registered' })
  register(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: CreateEventRegistrationDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.registrationsService.register(
      { ...dto, eventId },
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Post(':eventId/register-guest')
  @ResponseMessage('Guest registration submitted successfully.')
  @ApiOperation({ summary: 'Register for an event (guest without account)' })
  @ApiResponse({ status: 201, description: 'Guest registration created' })
  @ApiResponse({ status: 400, description: 'Invalid registration' })
  @ApiResponse({ status: 409, description: 'Already registered' })
  registerGuest(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: GuestRegistrationDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.registrationsService.registerGuest(
      { ...dto, eventId },
      getRequestInfo(request),
    );
  }

  @Get('my-registrations')
  @RequirePermissions('events.registrations.read')
  @ResponseMessage('My registrations retrieved successfully.')
  @ApiOperation({ summary: 'View my registrations' })
  @ApiResponse({ status: 200, description: 'List of my registrations' })
  findMyRegistrations(
    @Query() query: QueryEventRegistrationDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.registrationsService.findMyRegistrations(
      request.user.id,
      query,
    );
  }

  @Get(':eventId/registrations')
  @RequirePermissions('events.registrations.read')
  @ResponseMessage('Event registrations retrieved successfully.')
  @ApiOperation({ summary: 'List registrations for an event' })
  @ApiResponse({ status: 200, description: 'List of event registrations' })
  findAll(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Query() query: QueryEventRegistrationDto,
  ) {
    return this.registrationsService.findAll({
      ...query,
      eventId,
    });
  }

  @Get('registrations/:id')
  @RequirePermissions('events.registrations.read')
  @ResponseMessage('Registration retrieved successfully.')
  @ApiOperation({ summary: 'Get a registration by ID' })
  @ApiResponse({ status: 200, description: 'Registration found' })
  @ApiResponse({ status: 404, description: 'Registration not found' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.registrationsService.findOne(id);
  }

  @Post('registrations/:id/approve')
  @RequirePermissions('events.registrations.approve')
  @ResponseMessage('Registration approved successfully.')
  @ApiOperation({ summary: 'Approve a registration' })
  @ApiResponse({ status: 200, description: 'Registration approved' })
  @ApiResponse({ status: 400, description: 'Cannot approve registration' })
  @ApiResponse({ status: 404, description: 'Registration not found' })
  approve(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ApproveRegistrationDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.registrationsService.approve(
      id,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Post('registrations/:id/reject')
  @RequirePermissions('events.registrations.reject')
  @ResponseMessage('Registration rejected successfully.')
  @ApiOperation({ summary: 'Reject a registration' })
  @ApiResponse({ status: 200, description: 'Registration rejected' })
  @ApiResponse({ status: 400, description: 'Cannot reject registration' })
  @ApiResponse({ status: 404, description: 'Registration not found' })
  reject(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RejectRegistrationDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.registrationsService.reject(
      id,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Post('registrations/:id/cancel')
  @RequirePermissions('events.registrations.cancel')
  @ResponseMessage('Registration cancelled successfully.')
  @ApiOperation({ summary: 'Cancel a registration' })
  @ApiResponse({ status: 200, description: 'Registration cancelled' })
  @ApiResponse({ status: 400, description: 'Cannot cancel registration' })
  @ApiResponse({ status: 404, description: 'Registration not found' })
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: CancelRegistrationDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.registrationsService.cancel(
      id,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Get(':eventId/waitlist')
  @RequirePermissions('events.registrations.read')
  @ResponseMessage('Waiting list retrieved successfully.')
  @ApiOperation({ summary: 'View waiting list for an event' })
  @ApiResponse({ status: 200, description: 'Waiting list' })
  getWaitlist(@Param('eventId', ParseUUIDPipe) eventId: string) {
    return this.registrationsService.getWaitlist(eventId);
  }
}
