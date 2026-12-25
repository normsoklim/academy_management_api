import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';

import { SystemSetting } from './entities/system-setting.entity.js';
import { SystemSettingHistory } from './entities/system-setting-history.entity.js';
import { UserRole } from '../roles/entities/user-role.entity.js';

import { SettingsController } from './settings.controller.js';
import { SettingsService } from './settings.service.js';
import { RedisSettingsCacheService } from './cache/settings-cache.service.js';

import { AcademicSettingsController } from './controllers/academic-settings.controller.js';
import { AcademicSettingsService } from './services/academic-settings.service.js';

import { SystemPreferencesController } from './controllers/system-preferences.controller.js';
import { SystemPreferencesService } from './services/system-preferences.service.js';

import { SecuritySettingsController } from './controllers/security-settings.controller.js';
import { SecuritySettingsService } from './services/security-settings.service.js';

import { NotificationSettingsController } from './controllers/notification-settings.controller.js';
import { NotificationSettingsService } from './services/notification-settings.service.js';

import { EmailSettingsController } from './controllers/email-settings.controller.js';
import { EmailSettingsService } from './services/email-settings.service.js';

import { PaymentSettingsController } from './controllers/payment-settings.controller.js';
import { StorageSettingsController } from './controllers/storage-settings.controller.js';
import { PaymentStorageSettingsService } from './services/payment-storage-settings.service.js';

import { IntegrationSettingsController } from './controllers/integration-settings.controller.js';
import { IntegrationSettingsService } from './services/integration-settings.service.js';

import { MaintenanceSettingsController } from './controllers/maintenance-settings.controller.js';
import { MaintenanceSettingsService } from './services/maintenance-settings.service.js';

import { FeatureSettingsController } from './controllers/feature-settings.controller.js';
import { FeatureSettingsService } from './services/feature-settings.service.js';

import { BackupSettingsController } from './controllers/backup-settings.controller.js';
import { BackupSettingsService } from './services/backup-settings.service.js';

import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { PermissionsModule } from '../permissions/permissions.module.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      SystemSetting,
      SystemSettingHistory,
      // UserRole is required so PermissionsGuard (which needs
      // UserRoleRepository) can resolve its dependencies in this module.
      UserRole,
    ]),
    AuditLogsModule,
    PermissionsModule,
    ConfigModule,
  ],
  controllers: [
    SettingsController,
    AcademicSettingsController,
    SystemPreferencesController,
    SecuritySettingsController,
    NotificationSettingsController,
    EmailSettingsController,
    PaymentSettingsController,
    StorageSettingsController,
    IntegrationSettingsController,
    MaintenanceSettingsController,
    FeatureSettingsController,
    BackupSettingsController,
  ],
  providers: [
    SettingsService,
    AcademicSettingsService,
    SystemPreferencesService,
    SecuritySettingsService,
    NotificationSettingsService,
    EmailSettingsService,
    PaymentStorageSettingsService,
    IntegrationSettingsService,
    MaintenanceSettingsService,
    FeatureSettingsService,
    BackupSettingsService,
    {
      provide: 'SETTINGS_CACHE_SERVICE',
      useFactory: (configService: ConfigService) => {
        return new RedisSettingsCacheService(configService);
      },
      inject: [ConfigService],
    },
  ],
  exports: [SettingsService, 'SETTINGS_CACHE_SERVICE'],
})
export class SettingsModule {}
