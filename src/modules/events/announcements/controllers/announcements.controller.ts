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

import { AnnouncementsService } from '../services/announcements.service.js';
import { CreateEventAnnouncementDto } from '../dto/create-event-announcement.dto.js';
import { UpdateEventAnnouncementDto } from '../dto/update-event-announcement.dto.js';
import { QueryEventAnnouncementDto } from '../dto/query-event-announcement.dto.js';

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

@ApiTags('Event Announcements')
@ApiBearerAuth()
@Controller('events')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class AnnouncementsController {
  constructor(private readonly announcementsService: AnnouncementsService) {}

  @Post(':eventId/announcements')
  @RequirePermissions('events.announcements.create')
  @ResponseMessage('Announcement created successfully.')
  @ApiOperation({ summary: 'Create an event announcement' })
  @ApiResponse({ status: 201, description: 'Announcement created' })
  @ApiResponse({ status: 404, description: 'Event not found' })
  create(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Body() dto: CreateEventAnnouncementDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.announcementsService.create(
      { ...dto, eventId },
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Get(':eventId/announcements')
  @RequirePermissions('events.announcements.read')
  @ResponseMessage('Announcements retrieved successfully.')
  @ApiOperation({ summary: 'List event announcements' })
  @ApiResponse({ status: 200, description: 'List of announcements' })
  findAll(
    @Param('eventId', ParseUUIDPipe) eventId: string,
    @Query() query: QueryEventAnnouncementDto,
  ) {
    return this.announcementsService.findAll({
      ...query,
      eventId,
    });
  }

  @Get('announcements/:id')
  @RequirePermissions('events.announcements.read')
  @ResponseMessage('Announcement retrieved successfully.')
  @ApiOperation({ summary: 'Get an announcement by ID' })
  @ApiResponse({ status: 200, description: 'Announcement found' })
  @ApiResponse({ status: 404, description: 'Announcement not found' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.announcementsService.findOne(id);
  }

  @Patch('announcements/:id')
  @RequirePermissions('events.announcements.update')
  @ResponseMessage('Announcement updated successfully.')
  @ApiOperation({ summary: 'Update an announcement' })
  @ApiResponse({ status: 200, description: 'Announcement updated' })
  @ApiResponse({ status: 404, description: 'Announcement not found' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEventAnnouncementDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.announcementsService.update(
      id,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Post('announcements/:id/publish')
  @RequirePermissions('events.announcements.publish')
  @ResponseMessage('Announcement published successfully.')
  @ApiOperation({ summary: 'Publish an announcement' })
  @ApiResponse({ status: 200, description: 'Announcement published' })
  @ApiResponse({ status: 400, description: 'Cannot publish announcement' })
  @ApiResponse({ status: 404, description: 'Announcement not found' })
  publish(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.announcementsService.publish(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Post('announcements/:id/archive')
  @RequirePermissions('events.announcements.archive')
  @ResponseMessage('Announcement archived successfully.')
  @ApiOperation({ summary: 'Archive an announcement' })
  @ApiResponse({ status: 200, description: 'Announcement archived' })
  @ApiResponse({ status: 400, description: 'Cannot archive announcement' })
  @ApiResponse({ status: 404, description: 'Announcement not found' })
  archive(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.announcementsService.archive(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Delete('announcements/:id')
  @RequirePermissions('events.announcements.delete')
  @ResponseMessage('Announcement deleted successfully.')
  @ApiOperation({ summary: 'Soft-delete an announcement' })
  @ApiResponse({ status: 200, description: 'Announcement deleted' })
  @ApiResponse({ status: 400, description: 'Cannot delete announcement' })
  @ApiResponse({ status: 404, description: 'Announcement not found' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.announcementsService.remove(id, request.user.id, getRequestInfo(request));
  }
}
