import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import {
  EventCategory,
  Event,
  EventSchedule,
  EventRegistration,
  EventRegistrationStatusHistory,
  EventInvitation,
  EventAnnouncement,
} from './entities/index.js';

import { CategoriesModule } from './categories/categories.module.js';
import { EventManagementModule } from './events/events.module.js';
import { SchedulesModule } from './schedules/schedules.module.js';
import { RegistrationsModule } from './registrations/registrations.module.js';
import { InvitationsModule } from './invitations/invitations.module.js';
import { AnnouncementsModule } from './announcements/announcements.module.js';
import { ReportsModule } from './reports/reports.module.js';

import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { PermissionsModule } from '../permissions/permissions.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { RolesModule } from '../roles/roles.module.js';
import { EventsAuthorizationService } from './authorization/events-authorization.service.js';
import { UserRole } from '../roles/entities/user-role.entity.js';
import { Role } from '../roles/entities/role.entity.js';
import { Permission } from '../permissions/entities/permission.entity.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      EventCategory,
      Event,
      EventSchedule,
      EventRegistration,
      EventRegistrationStatusHistory,
      EventInvitation,
      EventAnnouncement,
      UserRole,
      Role,
      Permission,
    ]),
    CategoriesModule,
    EventManagementModule,
    SchedulesModule,
    RegistrationsModule,
    InvitationsModule,
    AnnouncementsModule,
    ReportsModule,
    AuditLogsModule,
    PermissionsModule,
    NotificationsModule,
    RolesModule,
  ],
  providers: [EventsAuthorizationService],
  exports: [
    CategoriesModule,
    EventManagementModule,
    SchedulesModule,
    RegistrationsModule,
    InvitationsModule,
    AnnouncementsModule,
    ReportsModule,
    EventsAuthorizationService,
  ],
})
export class EventsModule {}
