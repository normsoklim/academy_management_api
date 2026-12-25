import {
  Body,
  Controller,
  Get,
  Patch,
  Req,
  UnauthorizedException,
} from '@nestjs/common';

import { BackupSettingsService } from '../services/backup-settings.service.js';
import { UpdateBackupSettingsDto } from '../dto/update-backup-settings.dto.js';

interface AuthenticatedRequest {
  user?: {
    sub?: string;
    id?: string;
  };
}

@Controller('settings/backup')
export class BackupSettingsController {
  constructor(
    private readonly backupSettingsService: BackupSettingsService,
  ) {}

  @Get()
  getBackupSettings() {
    return this.backupSettingsService.getBackupSettings();
  }

  @Patch()
  updateBackupSettings(
    @Body() dto: UpdateBackupSettingsDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const actorId = req.user?.sub ?? req.user?.id;

    if (!actorId) {
      throw new UnauthorizedException(
        'Authenticated user ID is missing.',
      );
    }

    return this.backupSettingsService.updateBackupSettings(
      dto,
      actorId,
    );
  }
}
