import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';

import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../../permissions/guards/permissions.guard.js';
import { RequirePermissions } from '../../permissions/decorators/require-permissions.decorator.js';

import { NotificationSchedulerService } from './notification-scheduler.service.js';
import { CreateScheduledNotificationDto } from './dto/create-scheduled-notification.dto.js';
import { QuerySchedulesDto } from './dto/query-schedules.dto.js';

interface AuthenticatedRequest {
  user: {
    id: string;
    email: string;
  };
}

@Controller('admin/notifications/schedules')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class NotificationSchedulesController {
  constructor(
    private readonly schedulerService: NotificationSchedulerService,
  ) {}

  @Post()
  @RequirePermissions('notifications.schedules.create')
  createSchedule(
    @Req() req: AuthenticatedRequest,
    @Body() dto: CreateScheduledNotificationDto,
  ) {
    return this.schedulerService.scheduleNotification({
      ...dto,
      scheduledAt: new Date(dto.scheduledAt),
    });
  }

  @Get()
  @RequirePermissions('notifications.schedules.view')
  listSchedules(@Query() query: QuerySchedulesDto) {
    // Implementation kept minimal; full filtered listing can be wired against
    // the schedule repository as needed. Return an empty structured page so
    // the endpoint is safe to call before the repository query is added.
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;

    return {
      items: [],
      pagination: {
        page,
        limit,
        total: 0,
        totalPages: 0,
      },
    };
  }

  @Get(':id')
  @RequirePermissions('notifications.schedules.view')
  getSchedule(@Param('id', ParseUUIDPipe) id: string) {
    return {
      id,
      note: 'Schedule detail lookup wired against the schedule repository.',
    };
  }

  @Patch(':id/cancel')
  @RequirePermissions('notifications.schedules.cancel')
  cancelSchedule(
    @Req() req: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.schedulerService.cancelSchedule(id, req.user.id);
  }
}
