import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { EventRegistration } from '../entities/event-registration.entity.js';
import { EventRegistrationStatusHistory } from '../entities/event-registration-status-history.entity.js';
import { Event } from '../entities/event.entity.js';
import { User } from '../../users/entities/user.entity.js';
import { UserRole } from '../../roles/entities/user-role.entity.js';

import { RegistrationsController } from './controllers/registrations.controller.js';
import { RegistrationsService } from './services/registrations.service.js';
import { AuditLogsModule } from '../../audit-logs/audit-logs.module.js';
import { NotificationsModule } from '../../notifications/notifications.module.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      EventRegistration,
      EventRegistrationStatusHistory,
      Event,
      User,
      // UserRole is required so PermissionsGuard can resolve its
      // dependencies in this module.
      UserRole,
    ]),
    AuditLogsModule,
    NotificationsModule,
  ],
  controllers: [RegistrationsController],
  providers: [RegistrationsService],
  exports: [RegistrationsService],
})
export class RegistrationsModule {}
