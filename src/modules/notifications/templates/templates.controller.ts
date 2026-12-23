import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';

import { TemplatesService } from './templates.service.js';
import type {
  CreateTemplateInput,
  UpdateTemplateInput,
  TemplateFilters,
} from './templates.service.js';
import { NotificationChannel } from '../common/enums/notification.enums.js';

import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../../permissions/guards/permissions.guard.js';
import { RequirePermissions } from '../../permissions/decorators/require-permissions.decorator.js';
import { ResponseMessage } from '../../../common/decorators/response-message.decorator.js';
import { getRequestInfo } from '../../../common/request-info.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
  };
}

@ApiTags('Notification Templates')
@ApiBearerAuth()
@Controller('notifications/templates')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class TemplatesController {
  constructor(private readonly templatesService: TemplatesService) {}

  @Get()
  @RequirePermissions('notifications.templates.view')
  @ResponseMessage('Notification templates retrieved successfully.')
  async findAll(
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('channel') channel?: NotificationChannel,
    @Query('isActive') isActive?: string,
    @Query('search') search?: string,
  ) {
    const filters: TemplateFilters = {
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 20,
    };

    if (channel) {
      filters.channel = channel;
    }

    if (isActive !== undefined) {
      filters.isActive = isActive === 'true';
    }

    if (search) {
      filters.search = search;
    }

    return this.templatesService.findAll(filters);
  }

  @Get(':id')
  @RequirePermissions('notifications.templates.view')
  @ResponseMessage('Notification template retrieved successfully.')
  async findById(@Param('id', ParseUUIDPipe) id: string) {
    return this.templatesService.findById(id);
  }

  @Post()
  @RequirePermissions('notifications.templates.create')
  @ResponseMessage('Notification template created successfully.')
  async createTemplate(
    @Req() request: AuthenticatedRequest,
    @Body() body: CreateTemplateInput,
  ) {
    return this.templatesService.createTemplate(
      {
        ...body,
        createdBy: request.user.id,
      },
      getRequestInfo(request),
    );
  }

  @Patch(':id')
  @RequirePermissions('notifications.templates.update')
  @ResponseMessage('Notification template updated successfully.')
  async updateTemplate(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: UpdateTemplateInput,
  ) {
    return this.templatesService.updateTemplate(id, {
      ...body,
      updatedBy: request.user.id,
    }, getRequestInfo(request));
  }

  @Patch(':id/activate')
  @RequirePermissions('notifications.templates.activate')
  @ResponseMessage('Notification template activated successfully.')
  async activateTemplate(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.templatesService.activate(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch(':id/deactivate')
  @RequirePermissions('notifications.templates.activate')
  @ResponseMessage('Notification template deactivated successfully.')
  async deactivateTemplate(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.templatesService.deactivate(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Post(':id/preview')
  @RequirePermissions('notifications.templates.preview')
  @ResponseMessage('Notification template preview generated successfully.')
  async previewTemplate(
    @Req() request: AuthenticatedRequest,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() data: Record<string, unknown>,
  ) {
    return this.templatesService.preview(id, data ?? {});
  }
}
