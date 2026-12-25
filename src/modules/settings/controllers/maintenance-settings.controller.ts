import {
  Body,
  Controller,
  Get,
  Patch,
  Req,
  UnauthorizedException,
} from '@nestjs/common';

import { MaintenanceSettingsService } from '../services/maintenance-settings.service.js';
import { UpdateMaintenanceSettingsDto } from '../dto/update-maintenance-settings.dto.js';

interface AuthenticatedRequest {
  user?: {
    sub?: string;
    id?: string;
  };
}

@Controller('settings/maintenance')
export class MaintenanceSettingsController {
  constructor(
    private readonly maintenanceSettingsService: MaintenanceSettingsService,
  ) {}

  @Get()
  getMaintenanceSettings() {
    return this.maintenanceSettingsService.getMaintenanceSettings();
  }

  @Get('public-status')
  getPublicMaintenanceStatus() {
    return this.maintenanceSettingsService.getPublicMaintenanceStatus();
  }

  @Patch()
  updateMaintenanceSettings(
    @Body() dto: UpdateMaintenanceSettingsDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const actorId = req.user?.sub ?? req.user?.id;

    if (!actorId) {
      throw new UnauthorizedException(
        'Authenticated user ID is missing.',
      );
    }

    return this.maintenanceSettingsService.updateMaintenanceSettings(
      dto,
      actorId,
    );
  }
}
