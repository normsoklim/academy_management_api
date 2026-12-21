import {
  Body,
  Controller,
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

import { PromotionsService } from './promotions.service.js';
import { CreatePromotionDto } from './dto/create-promotion.dto.js';
import { UpdatePromotionDto } from './dto/update-promotion.dto.js';
import { QueryPromotionsDto } from './dto/query-promotions.dto.js';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../permissions/guards/permissions.guard.js';
import { RequirePermissions } from '../permissions/decorators/require-permissions.decorator.js';

import { ResponseMessage } from '../../common/decorators/response-message.decorator.js';
import { getRequestInfo } from '../../common/request-info.js';

interface AuthenticatedRequest extends Request {
  user: {
    id: string;
    email: string;
  };
}

@ApiTags('Promotions')
@ApiBearerAuth()
@Controller('promotions')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class PromotionsController {
  constructor(private readonly promotionsService: PromotionsService) {}

  @Post()
  @RequirePermissions('promotions.create')
  @ResponseMessage('Promotion created successfully.')
  @ApiOperation({ summary: 'Create a new promotion' })
  @ApiResponse({ status: 201, description: 'Promotion created successfully' })
  @ApiResponse({ status: 400, description: 'Invalid promotion configuration' })
  @ApiResponse({ status: 409, description: 'Promotion code conflict' })
  create(
    @Body() dto: CreatePromotionDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.promotionsService.create(
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Get()
  @RequirePermissions('promotions.read')
  @ResponseMessage('Promotions retrieved successfully.')
  @ApiOperation({
    summary: 'List promotions with pagination, search, and filters',
  })
  @ApiResponse({ status: 200, description: 'List of promotions' })
  findAll(@Query() query: QueryPromotionsDto) {
    return this.promotionsService.findAll(query);
  }

  @Get(':id')
  @RequirePermissions('promotions.read')
  @ResponseMessage('Promotion retrieved successfully.')
  @ApiOperation({ summary: 'Get a promotion by ID' })
  @ApiResponse({ status: 200, description: 'Promotion found' })
  @ApiResponse({ status: 404, description: 'Promotion not found' })
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.promotionsService.findOne(id);
  }

  @Patch(':id')
  @RequirePermissions('promotions.update')
  @ResponseMessage('Promotion updated successfully.')
  @ApiOperation({ summary: 'Update a promotion' })
  @ApiResponse({ status: 200, description: 'Promotion updated successfully' })
  @ApiResponse({
    status: 400,
    description: 'Invalid promotion configuration or promotion cannot be modified',
  })
  @ApiResponse({ status: 404, description: 'Promotion not found' })
  @ApiResponse({ status: 409, description: 'Promotion code conflict' })
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePromotionDto,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.promotionsService.update(
      id,
      dto,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch(':id/activate')
  @RequirePermissions('promotions.activate')
  @ResponseMessage('Promotion activated successfully.')
  @ApiOperation({ summary: 'Activate a promotion' })
  @ApiResponse({ status: 200, description: 'Promotion activated successfully' })
  @ApiResponse({
    status: 400,
    description: 'Promotion cannot be activated',
  })
  @ApiResponse({ status: 404, description: 'Promotion not found' })
  activate(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.promotionsService.activate(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }

  @Patch(':id/disable')
  @RequirePermissions('promotions.disable')
  @ResponseMessage('Promotion disabled successfully.')
  @ApiOperation({ summary: 'Disable a promotion' })
  @ApiResponse({ status: 200, description: 'Promotion disabled successfully' })
  @ApiResponse({
    status: 400,
    description: 'Promotion is already disabled',
  })
  @ApiResponse({ status: 404, description: 'Promotion not found' })
  disable(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.promotionsService.disable(
      id,
      request.user.id,
      getRequestInfo(request),
    );
  }
}
