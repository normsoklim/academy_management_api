import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Notification } from './entities/notification.entity.js';
import { NotificationDelivery } from './entities/notification-delivery.entity.js';
import { NotificationDeliveryAttempt } from './entities/notification-delivery-attempt.entity.js';
import { NotificationTemplate } from './entities/notification-template.entity.js';
import { NotificationPreference } from './entities/notification-preference.entity.js';
import { NotificationOutbox } from './entities/notification-outbox.entity.js';
import { NotificationSchedule } from './schedules/entities/notification-schedule.entity.js';
import { NotificationAutomationRule } from './automation/entities/notification-automation-rule.entity.js';
import { User } from '../users/entities/user.entity.js';

import { NotificationService } from './services/notification.service.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationCoreService } from './notifications/notification-core.service.js';
import { NotificationPreferencesService } from './preferences/notification-preferences.service.js';
import { TemplatesService } from './templates/templates.service.js';
import { TemplatesController } from './templates/templates.controller.js';
import { NotificationTemplateRendererService } from './templates/notification-template-renderer.service.js';
import { InAppNotificationService } from './providers/in-app/in-app.service.js';
import { SmtpEmailService } from './providers/email/smtp-email.service.js';
import { OutboxService } from './outbox/outbox.service.js';
import { OutboxProcessor } from './outbox/outbox.processor.js';
import { NotificationProcessor } from './queue/notification.processor.js';
import { NotificationMonitoringController } from './monitoring/notification-monitoring.controller.js';
import { NotificationMonitoringService } from './monitoring/notification-monitoring.service.js';
import { NotificationMonitoringStatisticsService } from './monitoring/notification-monitoring.statistics.service.js';
import { NotificationSchedulerService } from './schedules/notification-scheduler.service.js';
import { NotificationScheduleDispatcherService } from './schedules/notification-schedule-dispatcher.service.js';
import { NotificationScheduleProcessor } from './schedules/notification-schedule.processor.js';
import { NotificationAutomationService } from './automation/notification-automation.service.js';
import { NotificationAutomationRunnerService } from './automation/notification-automation-runner.service.js';
import { NotificationSchedulesController } from './schedules/notification-schedules.controller.js';
import { NotificationAutomationController } from './automation/notification-automation.controller.js';
import { NotificationAnalyticsController } from './analytics/controllers/notification-analytics.controller.js';
import { NotificationAnalyticsService } from './analytics/services/notification-analytics.service.js';
import { NotificationDeliveryAnalyticsService } from './analytics/services/notification-delivery-analytics.service.js';
import { NotificationEngagementAnalyticsService } from './analytics/services/notification-engagement-analytics.service.js';

import { NotificationQueueModule } from './queue/notification-queue.module.js';

import { PermissionsModule } from '../permissions/permissions.module.js';
import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { UserRole } from '../roles/entities/user-role.entity.js';

export const EMAIL_PROVIDER = 'EMAIL_PROVIDER';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Notification,
      NotificationDelivery,
      NotificationDeliveryAttempt,
      NotificationTemplate,
      NotificationPreference,
      NotificationOutbox,
      NotificationSchedule,
      NotificationAutomationRule,
      User,
      UserRole
    ]),
    NotificationQueueModule,
    PermissionsModule,
    AuditLogsModule,
  ],
  controllers: [
    NotificationsController,
    TemplatesController,
    NotificationMonitoringController,
    NotificationSchedulesController,
    NotificationAutomationController,
    NotificationAnalyticsController,
  ],
  providers: [
    NotificationService,
    TemplatesService,
    NotificationTemplateRendererService,
    InAppNotificationService,
    OutboxService,
    SmtpEmailService,
    NotificationCoreService,
    {
      provide: EMAIL_PROVIDER,
      useExisting: SmtpEmailService,
    },
    NotificationProcessor,
    OutboxProcessor,
    NotificationPreferencesService,
    NotificationMonitoringService,
    NotificationMonitoringStatisticsService,
    NotificationSchedulerService,
    NotificationScheduleDispatcherService,
    NotificationScheduleProcessor,
    NotificationAutomationService,
    NotificationAutomationRunnerService,
    NotificationAnalyticsService,
    NotificationDeliveryAnalyticsService,
    NotificationEngagementAnalyticsService,
  ],
  exports: [
    NotificationService,
    NotificationCoreService,
    NotificationPreferencesService,
  ],
})
export class NotificationsModule {}
