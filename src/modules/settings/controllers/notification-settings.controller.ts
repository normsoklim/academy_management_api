import {
  Body,
  Controller,
  Get,
  Patch,
  Req,
  UnauthorizedException,
} from '@nestjs/common';

import { NotificationSettingsService } from '../services/notification-settings.service.js';
import { UpdateNotificationSettingsDto } from '../dto/update-notification-settings.dto.js';

interface AuthenticatedRequest {
  user?: {
    sub?: string;
    id?: string;
  };
}

@Controller('settings/notifications')
export class NotificationSettingsController {
  constructor(
    private readonly notificationSettingsService: NotificationSettingsService,
  ) {}

  @Get()
  getSettings() {
    return this.notificationSettingsService.getSettings();
  }

  @Patch()
  updateSettings(
    @Body() dto: UpdateNotificationSettingsDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const actorId = req.user?.sub ?? req.user?.id;

    if (!actorId) {
      throw new UnauthorizedException(
        'Authenticated user ID is missing.',
      );
    }

    return this.notificationSettingsService.updateSettings(
      dto,
      actorId,
    );
  }
}
