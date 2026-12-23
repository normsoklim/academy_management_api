import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { EventSchedule } from '../entities/event-schedule.entity.js';
import { Event } from '../entities/event.entity.js';
import { UserRole } from '../../roles/entities/user-role.entity.js';

import { SchedulesController } from './controllers/schedules.controller.js';
import { SchedulesService } from './services/schedules.service.js';
import { AuditLogsModule } from '../../audit-logs/audit-logs.module.js';
import { NotificationsModule } from '../../notifications/notifications.module.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      EventSchedule,
      Event,
      // UserRole is required so PermissionsGuard can resolve its
      // dependencies in this module.
      UserRole,
    ]),
    AuditLogsModule,
    NotificationsModule,
  ],
  controllers: [SchedulesController],
  providers: [SchedulesService],
  exports: [SchedulesService],
})
export class SchedulesModule {}
