import {
  Body,
  Controller,
  Get,
  Patch,
  Req,
  UnauthorizedException,
} from '@nestjs/common';

import { FeatureSettingsService } from '../services/feature-settings.service.js';
import { UpdateFeatureSettingsDto } from '../dto/update-feature-settings.dto.js';

interface AuthenticatedRequest {
  user?: {
    sub?: string;
    id?: string;
  };
}

@Controller('settings/features')
export class FeatureSettingsController {
  constructor(
    private readonly featureSettingsService: FeatureSettingsService,
  ) {}

  @Get()
  getFeatureSettings() {
    return this.featureSettingsService.getFeatureSettings();
  }

  @Patch()
  updateFeatureSettings(
    @Body() dto: UpdateFeatureSettingsDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const actorId = req.user?.sub ?? req.user?.id;

    if (!actorId) {
      throw new UnauthorizedException(
        'Authenticated user ID is missing.',
      );
    }

    return this.featureSettingsService.updateFeatureSettings(
      dto,
      actorId,
    );
  }
}
