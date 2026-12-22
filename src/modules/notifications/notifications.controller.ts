import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Query,
  Req,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';

import { NotificationService } from './services/notification.service.js';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../permissions/guards/permissions.guard.js';
import { RequirePermissions } from '../permissions/decorators/require-permissions.decorator.js';
import { ResponseMessage } from '../../common/decorators/response-message.decorator.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
  };
}

@ApiTags('Notifications')
@ApiBearerAuth()
@Controller('notifications')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class NotificationsController {
  constructor(private readonly notificationService: NotificationService) {}

  @Get()
  @RequirePermissions('notifications.read')
  @ResponseMessage('Notifications retrieved successfully.')
  async findAll(
    @Req() request: AuthenticatedRequest,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.notificationService.findAll(
      request.user.id,
      page ? Number(page) : 1,
      limit ? Number(limit) : 20,
    );
  }

  @Get('unread-count')
  @RequirePermissions('notifications.read')
  @ResponseMessage('Unread notification count retrieved successfully.')
  async getUnreadCount(@Req() request: AuthenticatedRequest) {
    return this.notificationService.getUnreadCount(request.user.id);
  }

  @Patch(':id/read')
  @RequirePermissions('notifications.read')
  @ResponseMessage('Notification marked as read.')
  async markAsRead(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.notificationService.markAsRead(id, request.user.id);
  }

  @Patch('read-all')
  @RequirePermissions('notifications.read')
  @ResponseMessage('All notifications marked as read.')
  async markAllAsRead(@Req() request: AuthenticatedRequest) {
    return this.notificationService.markAllAsRead(request.user.id);
  }

  @Get('preferences')
  @RequirePermissions('notifications.read')
  @ResponseMessage('Notification preferences retrieved successfully.')
  async getPreferences(@Req() request: AuthenticatedRequest) {
    return this.notificationService.getPreferences(request.user.id);
  }

  @Patch('preferences')
  @RequirePermissions('notifications.update')
  @ResponseMessage('Notification preference updated successfully.')
  async updatePreference(
    @Req() request: AuthenticatedRequest,
    @Body() body: { channel: string; enabled: boolean },
  ) {
    return this.notificationService.updatePreference(
      request.user.id,
      body.channel,
      body.enabled,
    );
  }
}
