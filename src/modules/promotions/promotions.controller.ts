import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Request, Response } from 'express';

import { PromotionsService } from './promotions.service.js';
import { DiscountCalculationService } from './services/discount-calculation.service.js';
import { PromotionUsageReportService } from './services/promotion-usage-report.service.js';
import { CreatePromotionDto } from './dto/create-promotion.dto.js';
import { UpdatePromotionDto } from './dto/update-promotion.dto.js';
import { QueryPromotionsDto } from './dto/query-promotions.dto.js';
import { PreviewDiscountDto } from './dto/preview-discount.dto.js';
import { QueryPromotionUsageDto } from './dto/query-promotion-usage.dto.js';
import { QueryPromotionReportDto } from './dto/query-promotion-report.dto.js';

import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../permissions/guards/permissions.guard.js';
import { RequirePermissions } from '../permissions/decorators/require-permissions.decorator.js';

import { ResponseMessage } from '../../common/decorators/response-message.decorator.js';
import { SkipResponseTransform } from '../../common/decorators/skip-response-transform.decorator.js';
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
  constructor(
    private readonly promotionsService: PromotionsService,
    private readonly discountCalculationService: DiscountCalculationService,
    private readonly promotionUsageReportService: PromotionUsageReportService,
  ) {}

  @Post('preview')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions('enrollments.create')
  @ResponseMessage('Discount preview calculated successfully.')
  @ApiOperation({
    summary: 'Preview the enrollment price with the winning discount',
  })
  @ApiResponse({ status: 200, description: 'Price preview calculated' })
  @ApiResponse({ status: 400, description: 'Invalid batch price' })
  @ApiResponse({ status: 404, description: 'Batch not found' })
  previewDiscount(
    @Req() request: AuthenticatedRequest,
    @Body() dto: PreviewDiscountDto,
  ) {
    return this.discountCalculationService.preview({
      userId: request.user.id,
      batchId: dto.batchId,
      promoCode: dto.promoCode,
      groupParticipantCount: dto.groupParticipantCount,
    });
  }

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

  @Get('usage-overview')
  @RequirePermissions('promotions.reports.read')
  @ResponseMessage('Promotion usage overview retrieved successfully.')
  @ApiOperation({ summary: 'Get usage statistics across all promotions' })
  @ApiResponse({ status: 200, description: 'Promotion usage overview' })
  getUsageOverview(@Query() query: QueryPromotionReportDto) {
    return this.promotionUsageReportService.getUsageOverview(
      query.fromDate,
      query.toDate,
    );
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

  @Get(':id/usage-summary')
  @RequirePermissions('promotions.usage.read')
  @ResponseMessage('Promotion usage summary retrieved successfully.')
  @ApiOperation({ summary: 'Get the usage summary for one promotion' })
  @ApiResponse({ status: 200, description: 'Promotion usage summary' })
  @ApiResponse({ status: 404, description: 'Promotion not found' })
  getUsageSummary(@Param('id', ParseUUIDPipe) id: string) {
    return this.promotionUsageReportService.getPromotionSummary(id);
  }

  @Get(':id/usages')
  @RequirePermissions('promotions.usage.read')
  @ResponseMessage('Promotion usages retrieved successfully.')
  @ApiOperation({ summary: 'Get paginated redemption history for one promotion' })
  @ApiResponse({ status: 200, description: 'Promotion usage history' })
  @ApiResponse({ status: 404, description: 'Promotion not found' })
  getPromotionUsages(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: QueryPromotionUsageDto,
  ) {
    return this.promotionUsageReportService.getPromotionUsages(id, query);
  }

  @Get(':id/remaining-capacity')
  @RequirePermissions('promotions.usage.read')
  @ResponseMessage('Promotion remaining capacity retrieved successfully.')
  @ApiOperation({ summary: 'Get the remaining usage capacity for one promotion' })
  @ApiResponse({ status: 200, description: 'Remaining promotion capacity' })
  @ApiResponse({ status: 404, description: 'Promotion not found' })
  getRemainingCapacity(@Param('id', ParseUUIDPipe) id: string) {
    return this.promotionUsageReportService.getRemainingCapacity(id);
  }

  @Get(':id/export')
  @RequirePermissions('promotions.usage.export')
  @SkipResponseTransform()
  @ApiOperation({ summary: 'Export promotion usage history as CSV' })
  @ApiResponse({ status: 200, description: 'CSV file download' })
  @ApiResponse({ status: 404, description: 'Promotion not found' })
  async exportPromotionUsages(
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: AuthenticatedRequest,
    @Res() response: Response,
  ): Promise<void> {
    const csv = await this.promotionUsageReportService.exportPromotionUsages(
      id,
      request.user.id,
      getRequestInfo(request),
    );
    const buffer = Buffer.from(`\uFEFF${csv}`, 'utf8');

    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="promotion-${id}-usages.csv"`,
    );
    response.setHeader('Content-Length', String(buffer.length));
    response.setHeader('Cache-Control', 'private, no-store');
    response.send(buffer);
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

  @Post(':id/activate')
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

  @Post(':id/disable')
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
