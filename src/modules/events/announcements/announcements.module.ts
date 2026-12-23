import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { EventAnnouncement } from '../entities/event-announcement.entity.js';
import { Event } from '../entities/event.entity.js';
import { EventRegistration } from '../entities/event-registration.entity.js';
import { User } from '../../users/entities/user.entity.js';
import { UserRole } from '../../roles/entities/user-role.entity.js';

import { AnnouncementsController } from './controllers/announcements.controller.js';
import { AnnouncementsService } from './services/announcements.service.js';
import { AuditLogsModule } from '../../audit-logs/audit-logs.module.js';
import { NotificationsModule } from '../../notifications/notifications.module.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      EventAnnouncement,
      Event,
      EventRegistration,
      User,
      // UserRole is required so PermissionsGuard can resolve its
      // dependencies in this module.
      UserRole,
    ]),
    AuditLogsModule,
    NotificationsModule,
  ],
  controllers: [AnnouncementsController],
  providers: [AnnouncementsService],
  exports: [AnnouncementsService],
})
export class AnnouncementsModule {}
