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

import { EventsService } from '../services/events.service.js';
import { CreateEventDto } from '../dto/create-event.dto.js';
import { UpdateEventDto } from '../dto/update-event.dto.js';
import { QueryEventDto } from '../dto/query-event.dto.js';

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

@ApiTags('Events')
@ApiBearerAuth()
@Controller('events')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class EventsController {
  constructor(private readonly eventsService: EventsService) {}

  @Post()
  @RequirePermissions('events.create')
  @ResponseMessage('Event created successfully.')
  @ApiOperation({ summary: 'Create an event' })
  @ApiResponse({ status: 201, description: 'Event created successfully' })
  @ApiResponse({ status: 409, description: 'Event slug already exists' })
  create(
    @Body() dto: CreateEventDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.eventsService.create(dto, request.user.id, getRequestInfo(request));
  }

  @Get()
  @RequirePermissions('events.read')
  @ResponseMessage('Events retrieved successfully.')
  @ApiOperation({ summary: 'List events' })
  @ApiResponse({ status: 200, description: 'List of events' })
  findAll(@Query() query: QueryEventDto) {
    return this.eventsService.findAll(query);
  }

  @Get(':id')
  @RequirePermissions('events.read')
  @ResponseMessage('Event retrieved successfully.')
  @ApiOperation({ summary: 'Get an event by ID' })
  @ApiResponse({ status: 200, description: 'Event found' })
  @ApiResponse({ status: 404, description: 'Event not found' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.eventsService.findOne(id);
  }

  @Patch(':id')
  @RequirePermissions('events.update')
  @ResponseMessage('Event updated successfully.')
  @ApiOperation({ summary: 'Update an event' })
  @ApiResponse({ status: 200, description: 'Event updated' })
  @ApiResponse({ status: 404, description: 'Event not found' })
  @ApiResponse({ status: 409, description: 'Event slug already exists' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEventDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.eventsService.update(id, dto, request.user.id, getRequestInfo(request));
  }

  @Patch(':id/publish')
  @RequirePermissions('events.publish')
  @ResponseMessage('Event published successfully.')
  @ApiOperation({ summary: 'Publish an event' })
  @ApiResponse({ status: 200, description: 'Event published' })
  @ApiResponse({ status: 400, description: 'Cannot publish event' })
  @ApiResponse({ status: 404, description: 'Event not found' })
  publish(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.eventsService.publish(id, request.user.id, getRequestInfo(request));
  }

  @Patch(':id/complete')
  @RequirePermissions('events.complete')
  @ResponseMessage('Event completed successfully.')
  @ApiOperation({ summary: 'Complete an event' })
  @ApiResponse({ status: 200, description: 'Event completed' })
  @ApiResponse({ status: 400, description: 'Cannot complete event' })
  @ApiResponse({ status: 404, description: 'Event not found' })
  complete(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.eventsService.complete(id, request.user.id, getRequestInfo(request));
  }

  @Patch(':id/cancel')
  @RequirePermissions('events.cancel')
  @ResponseMessage('Event cancelled successfully.')
  @ApiOperation({ summary: 'Cancel an event' })
  @ApiResponse({ status: 200, description: 'Event cancelled' })
  @ApiResponse({ status: 400, description: 'Cannot cancel event' })
  @ApiResponse({ status: 404, description: 'Event not found' })
  cancel(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: { reason?: string },
    @Req() request: AuthenticatedRequest,
  ) {
    return this.eventsService.cancel(id, body.reason, request.user.id, getRequestInfo(request));
  }

  @Delete(':id')
  @RequirePermissions('events.delete')
  @ResponseMessage('Event deleted successfully.')
  @ApiOperation({ summary: 'Soft-delete an event' })
  @ApiResponse({ status: 200, description: 'Event deleted' })
  @ApiResponse({ status: 400, description: 'Cannot delete event' })
  @ApiResponse({ status: 404, description: 'Event not found' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.eventsService.remove(id, request.user.id, getRequestInfo(request));
  }
}
