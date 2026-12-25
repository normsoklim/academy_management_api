import {
  Body,
  Controller,
  Get,
  Patch,
  Req,
  UnauthorizedException,
} from '@nestjs/common';

import { PaymentStorageSettingsService } from '../services/payment-storage-settings.service.js';
import { UpdateStorageSettingsDto } from '../dto/update-storage-settings.dto.js';
import { SettingCategory } from '../enums/setting-category.enum.js';

interface AuthenticatedRequest {
  user?: {
    sub?: string;
    id?: string;
  };
}

@Controller('settings/storage')
export class StorageSettingsController {
  constructor(
    private readonly service: PaymentStorageSettingsService,
  ) {}

  @Get()
  getSettings() {
    return this.service.getSettings(SettingCategory.STORAGE);
  }

  @Patch()
  updateSettings(
    @Body() dto: UpdateStorageSettingsDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const actorId = req.user?.sub ?? req.user?.id;

    if (!actorId) {
      throw new UnauthorizedException(
        'Authenticated user ID is missing.',
      );
    }

    return this.service.updateStorageSettings(dto, actorId);
  }
}
