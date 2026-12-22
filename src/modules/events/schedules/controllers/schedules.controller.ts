import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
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

import { SchedulesService } from '../services/schedules.service.js';
import { CreateEventScheduleDto } from '../dto/create-event-schedule.dto.js';
import { UpdateEventScheduleDto } from '../dto/update-event-schedule.dto.js';
import { ReorderSchedulesDto } from '../dto/reorder-schedules.dto.js';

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

@ApiTags('Event Schedules')
@ApiBearerAuth()
@Controller('events/:eventId/schedules')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class SchedulesController {
  constructor(private readonly schedulesService: SchedulesService) {}

  @Post()
  @RequirePermissions('events.schedules.create')
  @ResponseMessage('Event schedule created successfully.')
  @ApiOperation({ summary: 'Create an event schedule' })
  @ApiResponse({ status: 201, description: 'Schedule created' })
  @ApiResponse({ status: 400, description: 'Invalid schedule' })
  @ApiResponse({ status: 404, description: 'Event not found' })
  create(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: CreateEventScheduleDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.schedulesService.create(
      eventId,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Get()
  @RequirePermissions('events.schedules.read')
  @ResponseMessage('Event schedules retrieved successfully.')
  @ApiOperation({ summary: 'List event schedules' })
  @ApiResponse({ status: 200, description: 'List of schedules' })
  findAll(@Param('eventId', ParseUUIDPipe) eventId: string) {
    return this.schedulesService.findAll(eventId);
  }

  @Get(':id')
  @RequirePermissions('events.schedules.read')
  @ResponseMessage('Event schedule retrieved successfully.')
  @ApiOperation({ summary: 'Get an event schedule by ID' })
  @ApiResponse({ status: 200, description: 'Schedule found' })
  @ApiResponse({ status: 404, description: 'Schedule not found' })
  findOne(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.schedulesService.findOne(id);
  }

  @Patch(':id')
  @RequirePermissions('events.schedules.update')
  @ResponseMessage('Event schedule updated successfully.')
  @ApiOperation({ summary: 'Update an event schedule' })
  @ApiResponse({ status: 200, description: 'Schedule updated' })
  @ApiResponse({ status: 400, description: 'Invalid schedule' })
  @ApiResponse({ status: 404, description: 'Schedule not found' })
  update(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEventScheduleDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.schedulesService.update(id, dto, request.user.id, getRequestInfo(request));
  }

  @Patch('reorder')
  @RequirePermissions('events.schedules.reorder')
  @ResponseMessage('Event schedules reordered successfully.')
  @ApiOperation({ summary: 'Reorder event schedules' })
  @ApiResponse({ status: 200, description: 'Schedules reordered' })
  @ApiResponse({ status: 404, description: 'Event or schedule not found' })
  reorder(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: ReorderSchedulesDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.schedulesService.reorder(
      eventId,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Delete(':id')
  @RequirePermissions('events.schedules.delete')
  @ResponseMessage('Event schedule deleted successfully.')
  @ApiOperation({ summary: 'Soft-delete an event schedule' })
  @ApiResponse({ status: 200, description: 'Schedule deleted' })
  @ApiResponse({ status: 404, description: 'Schedule not found' })
  remove(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.schedulesService.remove(id, request.user.id, getRequestInfo(request));
  }
}
