import {
  Body,
  Controller,
  Get,
  Patch,
  Req,
  UnauthorizedException,
} from '@nestjs/common';

import { EmailSettingsService } from '../services/email-settings.service.js';
import { UpdateEmailSettingsDto } from '../dto/update-email-settings.dto.js';

interface AuthenticatedRequest {
  user?: {
    sub?: string;
    id?: string;
  };
}

@Controller('settings/email')
export class EmailSettingsController {
  constructor(
    private readonly emailSettingsService: EmailSettingsService,
  ) {}

  @Get()
  getSettings() {
    return this.emailSettingsService.getSettings();
  }

  @Patch()
  updateSettings(
    @Body() dto: UpdateEmailSettingsDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const actorId = req.user?.sub ?? req.user?.id;

    if (!actorId) {
      throw new UnauthorizedException(
        'Authenticated user ID is missing.',
      );
    }

    return this.emailSettingsService.updateSettings(
      dto,
      actorId,
    );
  }
}
