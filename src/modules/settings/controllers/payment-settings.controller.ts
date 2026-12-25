import {
  Body,
  Controller,
  Get,
  Patch,
  Req,
  UnauthorizedException,
} from '@nestjs/common';

import { PaymentStorageSettingsService } from '../services/payment-storage-settings.service.js';
import { UpdatePaymentSettingsDto } from '../dto/update-payment-settings.dto.js';
import { SettingCategory } from '../enums/setting-category.enum.js';

interface AuthenticatedRequest {
  user?: {
    sub?: string;
    id?: string;
  };
}

@Controller('settings/payment')
export class PaymentSettingsController {
  constructor(
    private readonly service: PaymentStorageSettingsService,
  ) {}

  @Get()
  getSettings() {
    return this.service.getSettings(SettingCategory.PAYMENT);
  }

  @Patch()
  updateSettings(
    @Body() dto: UpdatePaymentSettingsDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const actorId = req.user?.sub ?? req.user?.id;

    if (!actorId) {
      throw new UnauthorizedException(
        'Authenticated user ID is missing.',
      );
    }

    return this.service.updatePaymentSettings(dto, actorId);
  }
}
