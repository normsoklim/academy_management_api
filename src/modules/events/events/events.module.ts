import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Event } from '../entities/event.entity.js';
import { EventCategory } from '../entities/event-category.entity.js';
import { User } from '../../users/entities/user.entity.js';
import { UserRole } from '../../roles/entities/user-role.entity.js';

import { EventsController } from './controllers/events.controller.js';
import { EventsService } from './services/events.service.js';
import { EventsNotificationService } from '../notifications/events-notification.service.js';
import { AuditLogsModule } from '../../audit-logs/audit-logs.module.js';
import { NotificationsModule } from '../../notifications/notifications.module.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Event,
      EventCategory,
      User,
      // UserRole is required so PermissionsGuard can resolve its
      // dependencies in this module.
      UserRole,
    ]),
    AuditLogsModule,
    NotificationsModule,
  ],
  controllers: [EventsController],
  providers: [EventsService, EventsNotificationService],
  exports: [EventsService, EventsNotificationService],
})
export class EventManagementModule {}
