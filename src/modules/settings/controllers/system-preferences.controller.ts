import {
  Body,
  Controller,
  Get,
  Patch,
  Req,
  UnauthorizedException,
} from '@nestjs/common';

import { SystemPreferencesService } from '../services/system-preferences.service.js';
import { UpdateSystemPreferencesDto } from '../dto/update-system-preferences.dto.js';

interface AuthenticatedRequest {
  user?: {
    sub?: string;
    id?: string;
  };
}

@Controller('settings/system-preferences')
export class SystemPreferencesController {
  constructor(
    private readonly systemPreferencesService: SystemPreferencesService,
  ) {}

  @Get()
  getPreferences() {
    return this.systemPreferencesService.getPreferences();
  }

  @Patch()
  updatePreferences(
    @Body() dto: UpdateSystemPreferencesDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const actorId = req.user?.sub ?? req.user?.id;

    if (!actorId) {
      throw new UnauthorizedException(
        'Authenticated user ID is missing.',
      );
    }

    return this.systemPreferencesService.updatePreferences(
      dto,
      actorId,
    );
  }
}
