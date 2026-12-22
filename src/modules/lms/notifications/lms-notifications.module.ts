import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { NotificationOutbox } from '../../notifications/entities/notification-outbox.entity.js';

import { LmsNotificationService } from './services/lms-notification.service.js';

@Module({
  imports: [TypeOrmModule.forFeature([NotificationOutbox])],
  providers: [LmsNotificationService],
  exports: [LmsNotificationService],
})
export class LmsNotificationsModule {}
