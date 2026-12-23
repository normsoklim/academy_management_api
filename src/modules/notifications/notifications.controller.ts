import {
  Body,
  Controller,
  Delete,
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
import { NotificationChannel, NotificationCategory } from './common/enums/notification.enums.js';
import { QueryNotificationsDto } from './notifications/dto/query-notifications.dto.js';
import { UpdateNotificationPreferencesDto } from './preferences/dto/update-notification-preferences.dto.js';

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
    @Query() query: QueryNotificationsDto,
  ) {
    return this.notificationService.findAll(request.user.id, query);
  }

  @Get('unread-count')
  @RequirePermissions('notifications.read')
  @ResponseMessage('Unread notification count retrieved successfully.')
  async getUnreadCount(@Req() request: AuthenticatedRequest) {
    return this.notificationService.getUnreadCount(request.user.id);
  }

  @Get(':id')
  @RequirePermissions('notifications.read')
  @ResponseMessage('Notification retrieved successfully.')
  async findOne(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.notificationService.findOne(request.user.id, id);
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

  @Delete(':id')
  @RequirePermissions('notifications.read')
  @ResponseMessage('Notification hidden successfully.')
  async hide(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.notificationService.hide(request.user.id, id);
  }

  @Get('preferences')
  @RequirePermissions('notifications.read')
  @ResponseMessage('Notification preferences retrieved successfully.')
  async getPreferences(@Req() request: AuthenticatedRequest) {
    return this.notificationService.getPreferences(request.user.id);
  }

  @Patch('preferences')
  @RequirePermissions('notifications.update')
  @ResponseMessage('Notification preferences updated successfully.')
  async updatePreferences(
    @Req() request: AuthenticatedRequest,
    @Body() body: UpdateNotificationPreferencesDto,
  ) {
    return this.notificationService.updatePreferences(request.user.id, body);
  }
}
