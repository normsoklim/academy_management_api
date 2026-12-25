import {
  Body,
  Controller,
  Get,
  Patch,
  Req,
  UnauthorizedException,
} from '@nestjs/common';

import { SecuritySettingsService } from '../services/security-settings.service.js';
import { UpdateSecuritySettingsDto } from '../dto/update-security-settings.dto.js';

interface AuthenticatedRequest {
  user?: {
    sub?: string;
    id?: string;
  };
}

@Controller('settings/security')
export class SecuritySettingsController {
  constructor(
    private readonly securitySettingsService: SecuritySettingsService,
  ) {}

  @Get()
  getSecuritySettings() {
    return this.securitySettingsService.getSecuritySettings();
  }

  @Patch()
  updateSecuritySettings(
    @Body() dto: UpdateSecuritySettingsDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const actorId = req.user?.sub ?? req.user?.id;

    if (!actorId) {
      throw new UnauthorizedException(
        'Authenticated user ID is missing.',
      );
    }

    return this.securitySettingsService.updateSecuritySettings(
      dto,
      actorId,
    );
  }
}
