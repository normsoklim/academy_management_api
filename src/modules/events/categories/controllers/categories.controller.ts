import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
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
import type { Request } from 'express';

import { CategoriesService } from '../services/categories.service.js';
import { CreateEventCategoryDto } from '../dto/create-event-category.dto.js';
import { UpdateEventCategoryDto } from '../dto/update-event-category.dto.js';
import { QueryEventCategoryDto } from '../dto/query-event-category.dto.js';

import { JwtAuthGuard } from '../../../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../../../permissions/guards/permissions.guard.js';
import { RequirePermissions } from '../../../permissions/decorators/require-permissions.decorator.js';

import { ResponseMessage } from '../../../../common/decorators/response-message.decorator.js';
import { getRequestInfo } from '../../../../common/request-info.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
    roles?: string[];
  };
}

@ApiTags('Event Categories')
@ApiBearerAuth()
@Controller('events/categories')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class CategoriesController {
  constructor(private readonly categoriesService: CategoriesService) {}

  @Post()
  @RequirePermissions('events.categories.create')
  @ResponseMessage('Event category created successfully.')
  @ApiOperation({ summary: 'Create an event category' })
  @ApiResponse({ status: 201, description: 'Category created successfully' })
  @ApiResponse({ status: 409, description: 'Category slug already exists' })
  create(
    @Body() dto: CreateEventCategoryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.categoriesService.create(
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Get()
  @RequirePermissions('events.categories.read')
  @ResponseMessage('Event categories retrieved successfully.')
  @ApiOperation({ summary: 'List event categories' })
  @ApiResponse({ status: 200, description: 'List of event categories' })
  findAll(
    @Query() query: QueryEventCategoryDto,
  ) {
    return this.categoriesService.findAll(query);
  }

  @Get(':id')
  @RequirePermissions('events.categories.read')
  @ResponseMessage('Event category retrieved successfully.')
  @ApiOperation({ summary: 'Get an event category by ID' })
  @ApiResponse({ status: 200, description: 'Category found' })
  @ApiResponse({ status: 404, description: 'Category not found' })
  findOne(
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.categoriesService.findOne(id);
  }

  @Patch(':id')
  @RequirePermissions('events.categories.update')
  @ResponseMessage('Event category updated successfully.')
  @ApiOperation({ summary: 'Update an event category' })
  @ApiResponse({ status: 200, description: 'Category updated' })
  @ApiResponse({ status: 404, description: 'Category not found' })
  @ApiResponse({ status: 409, description: 'Category slug already exists' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateEventCategoryDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.categoriesService.update(
      id,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch(':id/deactivate')
  @RequirePermissions('events.categories.deactivate')
  @ResponseMessage('Event category deactivated successfully.')
  @ApiOperation({ summary: 'Deactivate an event category' })
  @ApiResponse({ status: 200, description: 'Category deactivated' })
  @ApiResponse({ status: 400, description: 'Category already inactive' })
  @ApiResponse({ status: 404, description: 'Category not found' })
  deactivate(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.categoriesService.deactivate(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch(':id/activate')
  @RequirePermissions('events.categories.activate')
  @ResponseMessage('Event category activated successfully.')
  @ApiOperation({ summary: 'Activate an event category' })
  @ApiResponse({ status: 200, description: 'Category activated' })
  @ApiResponse({ status: 400, description: 'Category already active' })
  @ApiResponse({ status: 404, description: 'Category not found' })
  activate(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.categoriesService.activate(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Delete(':id')
  @RequirePermissions('events.categories.delete')
  @ResponseMessage('Event category deleted successfully.')
  @ApiOperation({ summary: 'Soft-delete an event category' })
  @ApiResponse({ status: 200, description: 'Category deleted' })
  @ApiResponse({ status: 400, description: 'Category has events' })
  @ApiResponse({ status: 404, description: 'Category not found' })
  remove(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.categoriesService.remove(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }
}
