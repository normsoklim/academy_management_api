import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';

import { SystemSetting } from './entities/system-setting.entity.js';
import { SystemSettingHistory } from './entities/system-setting-history.entity.js';

import { SettingsController } from './settings.controller.js';
import { SettingsService } from './settings.service.js';
import { RedisSettingsCacheService } from './cache/settings-cache.service.js';

import { AuditLogsModule } from '../audit-logs/audit-logs.module.js';
import { PermissionsModule } from '../permissions/permissions.module.js';

@Module({
  imports: [
    TypeOrmModule.forFeature([SystemSetting, SystemSettingHistory]),
    AuditLogsModule,
    PermissionsModule,
    ConfigModule,
  ],
  controllers: [SettingsController],
  providers: [
    SettingsService,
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
