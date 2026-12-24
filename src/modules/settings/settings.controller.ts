import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';

import { SettingsService } from './settings.service.js';
import {
  CreateSystemSettingDto,
  UpdateSystemSettingDto,
  QuerySystemSettingsDto,
  SystemSettingResponseDto,
  SystemSettingHistoryResponseDto,
  UpdateCategorySettingsDto,
} from './dto/index.js';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../permissions/guards/permissions.guard.js';
import { RequirePermissions } from '../permissions/decorators/require-permissions.decorator.js';
import { ResponseMessage } from '../../common/decorators/response-message.decorator.js';
import { getRequestInfo } from '../../common/request-info.js';
import type { Request } from 'express';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
  };
}

@ApiTags('Settings')
@ApiBearerAuth()
@Controller('settings')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class SettingsController {
  constructor(private readonly settingsService: SettingsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  @RequirePermissions('settings.create')
  @ResponseMessage('Setting created successfully.')
  @ApiOperation({ summary: 'Create a new system setting' })
  @ApiResponse({ status: 201, description: 'Setting created successfully' })
  @ApiResponse({ status: 400, description: 'Invalid setting configuration' })
  @ApiResponse({ status: 409, description: 'Setting key already exists' })
  create(
    @Body() dto: CreateSystemSettingDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.settingsService.create(
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Get()
  @RequirePermissions('settings.read')
  @ResponseMessage('Settings retrieved successfully.')
  @ApiOperation({ summary: 'List system settings with filters and pagination' })
  @ApiResponse({ status: 200, description: 'List of system settings' })
  findAll(@Query() query: QuerySystemSettingsDto) {
    return this.settingsService.findAll(query);
  }

  @Get('public')
  @RequirePermissions('settings.read')
  @ResponseMessage('Public settings retrieved successfully.')
  @ApiOperation({ summary: 'Get settings safe for public access' })
  @ApiResponse({ status: 200, description: 'Public system settings' })
  findPublic() {
    return this.settingsService.findPublic();
  }

  @Get('category/:category')
  @RequirePermissions('settings.read')
  @ResponseMessage('Category settings retrieved successfully.')
  @ApiOperation({ summary: 'Get settings by category' })
  @ApiResponse({ status: 200, description: 'Settings in the requested category' })
  findByCategory(@Param('category') category: string) {
    return this.settingsService.findByCategory(category);
  }

  @Get(':id')
  @RequirePermissions('settings.read')
  @ResponseMessage('Setting retrieved successfully.')
  @ApiOperation({ summary: 'Get a system setting by ID' })
  @ApiResponse({ status: 200, description: 'Setting found' })
  @ApiResponse({ status: 404, description: 'Setting not found' })
  findOne(@Param('id') id: string) {
    return this.settingsService.findOne(id);
  }

  @Get(':id/history')
  @RequirePermissions('settings.history.read')
  @ResponseMessage('Setting history retrieved successfully.')
  @ApiOperation({ summary: 'Get the change history for a setting' })
  @ApiResponse({ status: 200, description: 'Setting change history' })
  @ApiResponse({ status: 404, description: 'Setting not found' })
  getHistory(@Param('id') id: string) {
    return this.settingsService.findHistory(id);
  }

  @Patch(':id')
  @RequirePermissions('settings.update')
  @ResponseMessage('Setting updated successfully.')
  @ApiOperation({ summary: 'Update a system setting' })
  @ApiResponse({ status: 200, description: 'Setting updated successfully' })
  @ApiResponse({ status: 400, description: 'Invalid setting configuration' })
  @ApiResponse({ status: 404, description: 'Setting not found' })
  update(
    @Param('id') id: string,
    @Body() dto: UpdateSystemSettingDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.settingsService.update(
      id,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch('category/:category')
  @RequirePermissions('settings.update')
  @ResponseMessage('Category settings updated successfully.')
  @ApiOperation({ summary: 'Update multiple settings in a category' })
  @ApiResponse({ status: 200, description: 'Category settings updated' })
  @ApiResponse({ status: 400, description: 'Invalid setting configuration' })
  updateCategory(
    @Param('category') category: string,
    @Body() dto: UpdateCategorySettingsDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.settingsService.updateCategorySettings(
      category,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Delete(':id')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('settings.delete')
  @ResponseMessage('Setting deactivated successfully.')
  @ApiOperation({ summary: 'Deactivate a system setting (soft delete)' })
  @ApiResponse({ status: 200, description: 'Setting deactivated successfully' })
  @ApiResponse({ status: 404, description: 'Setting not found' })
  deactivate(
    @Param('id') id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.settingsService.deactivate(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }
}
