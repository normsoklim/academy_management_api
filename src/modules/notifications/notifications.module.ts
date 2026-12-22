import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Notification } from './entities/notification.entity.js';
import { NotificationTemplate } from './entities/notification-template.entity.js';
import { NotificationPreference } from './entities/notification-preference.entity.js';
import { NotificationDeliveryLog } from './entities/notification-delivery-log.entity.js';
import { NotificationOutbox } from './entities/notification-outbox.entity.js';

import { NotificationService } from './services/notification.service.js';
import { NotificationsController } from './notifications.controller.js';

import { UserRole } from '../roles/entities/user-role.entity.js';
import { PermissionsModule } from '../permissions/permissions.module.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Notification,
      NotificationTemplate,
      NotificationPreference,
      NotificationDeliveryLog,
      NotificationOutbox,
      // UserRole is required so PermissionsGuard can resolve its
      // dependencies in this module.
      UserRole,
    ]),
    PermissionsModule,
  ],
  controllers: [NotificationsController],
  providers: [NotificationService],
  exports: [NotificationService],
})
export class NotificationsModule {}
