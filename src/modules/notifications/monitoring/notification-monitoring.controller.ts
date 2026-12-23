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
} from '@nestjs/common';

import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../../permissions/guards/permissions.guard.js';
import { RequirePermissions } from '../../permissions/decorators/require-permissions.decorator.js';

import { NotificationMonitoringService } from './notification-monitoring.service.js';
import { NotificationMonitoringStatisticsService } from './notification-monitoring.statistics.service.js';

import { NotificationHistoryQueryDto } from './dto/notification-history-query.dto.js';
import { NotificationDeliveryQueryDto } from './dto/notification-delivery-query.dto.js';
import { RetryNotificationDeliveryDto } from './dto/retry-notification-delivery.dto.js';

interface AuthenticatedRequest {
  user: {
    id: string;
    email: string;
  };
}

@Controller('admin/notifications/monitoring')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class NotificationMonitoringController {
  constructor(
    private readonly monitoringService: NotificationMonitoringService,
    private readonly statisticsService: NotificationMonitoringStatisticsService,
  ) {}

  @Get('overview')
  @RequirePermissions('notifications.monitoring.view')
  getOverview() {
    return this.statisticsService.getOverview();
  }

  @Get('channel-statistics')
  @RequirePermissions('notifications.monitoring.view')
  getChannelStatistics() {
    return this.statisticsService.getChannelStatistics();
  }

  @Get('history')
  @RequirePermissions('notifications.monitoring.view')
  getHistory(@Query() query: NotificationHistoryQueryDto) {
    return this.monitoringService.getNotificationHistory(query);
  }

  @Get('failed')
  @RequirePermissions('notifications.monitoring.view')
  getFailed(@Query() query: NotificationDeliveryQueryDto) {
    return this.monitoringService.getFailedDeliveries(query);
  }

  @Get(':id')
  @RequirePermissions('notifications.monitoring.view')
  async getDetails(@Param('id') id: string) {
    return this.monitoringService.getNotificationDetails(id);
  }

  @Get('deliveries/:deliveryId/attempts')
  @RequirePermissions('notifications.monitoring.attempts.view')
  getAttempts(@Param('deliveryId') deliveryId: string) {
    return this.monitoringService.getDeliveryAttempts(deliveryId);
  }

  @Patch('deliveries/:deliveryId/retry')
  @RequirePermissions('notifications.monitoring.retry')
  async retryDelivery(
    @Param('deliveryId') deliveryId: string,
    @Body() dto: RetryNotificationDeliveryDto,
    @Req() req: AuthenticatedRequest,
  ) {
    return this.monitoringService.retryFailedDelivery(
      deliveryId,
      req.user.id,
      dto.reason,
    );
  }
}
