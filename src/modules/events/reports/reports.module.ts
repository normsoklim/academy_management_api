import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Event } from '../entities/event.entity.js';
import { EventRegistration } from '../entities/event-registration.entity.js';
import { EventCategory } from '../entities/event-category.entity.js';
import { UserRole } from '../../roles/entities/user-role.entity.js';

import { ReportsController } from './controllers/reports.controller.js';
import { ReportsService } from './services/reports.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Event,
      EventRegistration,
      EventCategory,
      // UserRole is required so PermissionsGuard (which needs
      // UserRoleRepository) can resolve its dependencies in this module.
      UserRole,
    ]),
  ],
  controllers: [ReportsController],
  providers: [ReportsService],
  exports: [ReportsService],
})
export class ReportsModule {}
