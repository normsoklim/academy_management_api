import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { EventInvitation } from '../entities/event-invitation.entity.js';
import { Event } from '../entities/event.entity.js';
import { User } from '../../users/entities/user.entity.js';
import { UserRole } from '../../roles/entities/user-role.entity.js';

import { InvitationsController } from './controllers/invitations.controller.js';
import { InvitationsService } from './services/invitations.service.js';
import { AuditLogsModule } from '../../audit-logs/audit-logs.module.js';
import { NotificationsModule } from '../../notifications/notifications.module.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      EventInvitation,
      Event,
      User,
      // UserRole is required so PermissionsGuard can resolve its
      // dependencies in this module.
      UserRole,
    ]),
    AuditLogsModule,
    NotificationsModule,
  ],
  controllers: [InvitationsController],
  providers: [InvitationsService],
  exports: [InvitationsService],
})
export class InvitationsModule {}
