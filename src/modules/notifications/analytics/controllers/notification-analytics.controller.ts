import {
  Controller,
  Get,
  Query,
  UseGuards,
} from '@nestjs/common';

import { JwtAuthGuard } from '../../../auth/guards/jwt-auth.guard.js';
import { PermissionsGuard } from '../../../permissions/guards/permissions.guard.js';
import { RequirePermissions } from '../../../permissions/decorators/require-permissions.decorator.js';

import { NotificationAnalyticsService } from '../services/notification-analytics.service.js';
import { NotificationDeliveryAnalyticsService } from '../services/notification-delivery-analytics.service.js';
import { NotificationEngagementAnalyticsService } from '../services/notification-engagement-analytics.service.js';

import { NotificationAnalyticsFilterDto } from '../dto/notification-analytics-filter.dto.js';
import { NotificationTrendFilterDto } from '../dto/notification-trend-filter.dto.js';
import {
  NotificationOverview,
  NotificationTrend,
  NotificationChannelStatistics,
  NotificationCategoryDistribution,
  NotificationDeliveryStatusDistribution,
  NotificationFailureStatistics,
  NotificationAttemptStatistics,
  NotificationEngagement,
  NotificationScheduleStatistics,
  NotificationAutomationRuleStatistics,
} from '../interfaces/notification-analytics.interfaces.js';

interface AuthenticatedRequest {
  user: {
    id: string;
    email: string;
  };
}

@Controller('admin/notifications/analytics')
@UseGuards(JwtAuthGuard, PermissionsGuard)
export class NotificationAnalyticsController {
  constructor(
    private readonly analyticsService: NotificationAnalyticsService,
    private readonly deliveryAnalyticsService: NotificationDeliveryAnalyticsService,
    private readonly engagementAnalyticsService: NotificationEngagementAnalyticsService,
  ) {}

  @Get('overview')
  @RequirePermissions('notifications.analytics.view')
  async getOverview(
    @Query() filter: NotificationAnalyticsFilterDto,
  ): Promise<NotificationOverview> {
    const [overview, channelStats] = await Promise.all([
      this.analyticsService.getOverview(filter),
      this.deliveryAnalyticsService.getChannelStatistics(filter),
    ]);

    const sent = channelStats.reduce(
      (sum: number, c: NotificationChannelStatistics) => sum + c.sent,
      0,
    );
    const delivered = channelStats.reduce(
      (sum: number, c: NotificationChannelStatistics) => sum + c.delivered,
      0,
    );
    const failed = channelStats.reduce(
      (sum: number, c: NotificationChannelStatistics) => sum + c.failed,
      0,
    );
    const pending = channelStats.reduce(
      (sum: number, c: NotificationChannelStatistics) => sum + c.pending,
      0,
    );
    const processing = channelStats.reduce(
      (sum: number, c: NotificationChannelStatistics) => sum + c.processing,
      0,
    );

    const terminal = sent + delivered + failed;
    const deliverySuccessRate =
      terminal > 0
        ? Number(Number(((sent + delivered) / terminal) * 100).toFixed(2))
        : 0;

    const engagement = await this.engagementAnalyticsService.getEngagement(
      filter,
    );
    const attempts = await this.deliveryAnalyticsService.getAttemptStatistics(
      filter,
    );

    return {
      ...overview,
      sent,
      delivered,
      failed,
      pending,
      processing,
      read: engagement.readCount,
      unread: engagement.unreadCount,
      deliverySuccessRate,
      averageAttempts: attempts.averageAttemptsPerDelivery,
    };
  }

  @Get('trends')
  @RequirePermissions('notifications.analytics.trends.view')
  async getTrends(
    @Query() filter: NotificationTrendFilterDto,
  ): Promise<NotificationTrend> {
    return this.analyticsService.getVolumeTrends(filter);
  }

  @Get('channels')
  @RequirePermissions('notifications.analytics.channels.view')
  async getChannels(
    @Query() filter: NotificationAnalyticsFilterDto,
  ): Promise<NotificationChannelStatistics[]> {
    return this.deliveryAnalyticsService.getChannelStatistics(filter);
  }

  @Get('categories')
  @RequirePermissions('notifications.analytics.categories.view')
  async getCategories(
    @Query() filter: NotificationAnalyticsFilterDto,
  ): Promise<NotificationCategoryDistribution[]> {
    return this.analyticsService.getCategoryDistribution(filter);
  }

  @Get('delivery-status')
  @RequirePermissions('notifications.analytics.delivery.view')
  async getDeliveryStatus(
    @Query() filter: NotificationAnalyticsFilterDto,
  ): Promise<NotificationDeliveryStatusDistribution[]> {
    return this.deliveryAnalyticsService.getDeliveryStatusDistribution(filter);
  }

  @Get('engagement')
  @RequirePermissions('notifications.analytics.engagement.view')
  async getEngagement(
    @Query() filter: NotificationAnalyticsFilterDto,
  ): Promise<NotificationEngagement> {
    return this.engagementAnalyticsService.getEngagement(filter);
  }

  @Get('failures')
  @RequirePermissions('notifications.analytics.failures.view')
  async getFailures(
    @Query() filter: NotificationAnalyticsFilterDto,
  ): Promise<NotificationFailureStatistics> {
    return this.deliveryAnalyticsService.getFailureStatistics(filter);
  }

  @Get('attempts')
  @RequirePermissions('notifications.analytics.attempts.view')
  async getAttempts(
    @Query() filter: NotificationAnalyticsFilterDto,
  ): Promise<NotificationAttemptStatistics> {
    return this.deliveryAnalyticsService.getAttemptStatistics(filter);
  }

  @Get('schedules')
  @RequirePermissions('notifications.analytics.schedules.view')
  async getSchedules(
    @Query() filter: NotificationAnalyticsFilterDto,
  ): Promise<NotificationScheduleStatistics> {
    return this.engagementAnalyticsService.getScheduleStatistics(filter);
  }

  @Get('automation-rules')
  @RequirePermissions('notifications.analytics.automation.view')
  async getAutomationRules(): Promise<NotificationAutomationRuleStatistics> {
    return this.engagementAnalyticsService.getAutomationRuleStatistics();
  }
}
