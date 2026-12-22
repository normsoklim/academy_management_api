import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { EventCategory } from '../entities/event-category.entity.js';
import { Event } from '../entities/event.entity.js';
import { CategoriesController } from './controllers/categories.controller.js';
import { CategoriesService } from './services/categories.service.js';
import { AuditLogsModule } from '../../audit-logs/audit-logs.module.js';

@Module({
  imports: [TypeOrmModule.forFeature([EventCategory, Event]), AuditLogsModule],
  controllers: [CategoriesController],
  providers: [CategoriesService],
  exports: [CategoriesService],
})
export class CategoriesModule {}
