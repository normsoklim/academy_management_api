import {
  Body,
  Controller,
  Get,
  Patch,
  Req,
  UnauthorizedException,
} from '@nestjs/common';

import { AcademicSettingsService } from '../services/academic-settings.service.js';
import { UpdateAcademicSettingsDto } from '../dto/update-academic-settings.dto.js';

interface AuthenticatedRequest {
  user?: {
    sub?: string;
    id?: string;
  };
}

@Controller('settings/academic')
export class AcademicSettingsController {
  constructor(
    private readonly academicSettingsService: AcademicSettingsService,
  ) {}

  @Get()
  getAcademicSettings() {
    return this.academicSettingsService.getAcademicSettings();
  }

  @Patch()
  updateAcademicSettings(
    @Body() dto: UpdateAcademicSettingsDto,
    @Req() req: AuthenticatedRequest,
  ) {
    const actorId = req.user?.sub ?? req.user?.id;

    if (!actorId) {
      throw new UnauthorizedException(
        'Authenticated user ID is missing.',
      );
    }

    return this.academicSettingsService.updateAcademicSettings(
      dto,
      actorId,
    );
  }
}
