import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';

import { Quiz } from '../../entities/quiz.entity.js';
import { UserRole } from '../../../roles/entities/user-role.entity.js';
import { AuditLogsModule } from '../../../audit-logs/audit-logs.module.js';
import { LmsAuthorizationModule } from '../../authorization/lms-authorization.module.js';
import { SettingsModule } from '../../../settings/settings.module.js';

import { QuizAnalyticsController } from './quiz-analytics.controller.js';
import { QuizAnalyticsService } from './quiz-analytics.service.js';
import { QuizAnalyticsRepository } from './quiz-analytics.repository.js';
import { QuizAnalyticsCacheService } from './quiz-analytics-cache.service.js';
import { QuizAnalyticsExportStorageService } from './quiz-analytics-export-storage.service.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([Quiz, UserRole]),
    AuditLogsModule,
    LmsAuthorizationModule,
    SettingsModule,
  ],
  controllers: [QuizAnalyticsController],
  providers: [
    QuizAnalyticsService,
    QuizAnalyticsRepository,
    QuizAnalyticsCacheService,
    QuizAnalyticsExportStorageService,
  ],
  exports: [QuizAnalyticsCacheService],
})
export class AnalyticsModule {}
