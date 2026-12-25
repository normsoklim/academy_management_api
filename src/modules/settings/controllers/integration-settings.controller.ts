import {
  Body,
  Controller,
  Get,
  Patch,
  Req,
  UnauthorizedException,
} from '@nestjs/common';

import { IntegrationSettingsService } from '../services/integration-settings.service.js';
import { UpdateIntegrationSettingsDto } from '../dto/update-integration-settings.dto.js';

interface AuthenticatedRequest {
  user?: {
    sub?: string;
    id?: string;
  };
}

@Controller('settings/integrations')
export class IntegrationSettingsController {
  constructor(
    private readonly integrationSettingsService: IntegrationSettingsService,
  ) {}

  @Get()
  getSettings() {
    return this.integrationSettingsService.getSettings();
  }

  @Patch()
  updateSettings(
    @Body() dto: UpdateIntegrationSettingsDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const actorId = req.user?.sub ?? req.user?.id;

    if (!actorId) {
      throw new UnauthorizedException(
        'Authenticated user ID is missing.',
      );
    }

    return this.integrationSettingsService.updateSettings(
      dto,
      actorId,
    );
  }
}
