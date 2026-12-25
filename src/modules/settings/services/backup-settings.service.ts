import {
  BadRequestException,
  Injectable,
} from '@nestjs/common';
import { DataSource, In } from 'typeorm';

import { SystemSetting } from '../entities/system-setting.entity.js';
import { SystemSettingHistory } from '../entities/system-setting-history.entity.js';

import { SettingCategory } from '../enums/setting-category.enum.js';
import { SettingValueType } from '../enums/setting-value-type.enum.js';
import { SettingActionType } from '../common/enums/setting-action-type.enum.js';

import { UpdateBackupSettingsDto } from '../dto/update-backup-settings.dto.js';

@Injectable()
export class BackupSettingsService {
  constructor(
    private readonly dataSource: DataSource,
  ) {}

  async getBackupSettings() {
    return this.dataSource.getRepository(SystemSetting).find({
      where: {
        category: SettingCategory.SYSTEM,
        settingKey: In([
          'backup.enabled',
          'backup.frequency',
          'backup.schedule_time',
          'backup.timezone',
          'backup.retention_days',
          'backup.storage_provider',
          'backup.encryption_required',
          'backup.include_database',
          'backup.include_files',
        ]),
        isActive: true,
      },
      order: {
        settingKey: 'ASC',
      },
    });
  }

  async updateBackupSettings(
    dto: UpdateBackupSettingsDto,
    actorId: string,
  ) {
    const entries = [
      {
        key: 'backup.enabled',
        value: dto.enabled,
        type: SettingValueType.BOOLEAN,
      },
      {
        key: 'backup.frequency',
        value: dto.frequency,
        type: SettingValueType.STRING,
      },
      {
        key: 'backup.schedule_time',
        value: dto.scheduleTime,
        type: SettingValueType.STRING,
      },
      {
        key: 'backup.timezone',
        value: dto.timezone,
        type: SettingValueType.STRING,
      },
      {
        key: 'backup.retention_days',
        value: dto.retentionDays,
        type: SettingValueType.NUMBER,
      },
      {
        key: 'backup.storage_provider',
        value: dto.storageProvider,
        type: SettingValueType.STRING,
      },
      {
        key: 'backup.encryption_required',
        value: dto.encryptionRequired,
        type: SettingValueType.BOOLEAN,
      },
      {
        key: 'backup.include_database',
        value: dto.includeDatabase,
        type: SettingValueType.BOOLEAN,
      },
      {
        key: 'backup.include_files',
        value: dto.includeFiles,
        type: SettingValueType.BOOLEAN,
      },
    ].filter((entry) => entry.value !== undefined);

    if (entries.length === 0) {
      throw new BadRequestException(
        'At least one backup setting must be provided.',
      );
    }

    return this.dataSource.transaction(async (manager) => {
      const settings = manager.getRepository(SystemSetting);
      const histories = manager.getRepository(SystemSettingHistory);

      const results: SystemSetting[] = [];

      for (const entry of entries) {
        let setting = await settings.findOne({
          where: { settingKey: entry.key },
        });

        if (setting && setting.category !== SettingCategory.SYSTEM) {
          throw new BadRequestException(
            `Setting ${entry.key} belongs to another category.`,
          );
        }

        const isNew = !setting;
        const oldValue = setting?.settingValue ?? null;

        if (!setting) {
          setting = settings.create({
            category: SettingCategory.SYSTEM,
            settingKey: entry.key,
            settingValue: entry.value!,
            valueType: entry.type,
            description: `Backup setting: ${entry.key}`,
            isPublic: false,
            isActive: true,
            createdBy: actorId,
            updatedBy: actorId,
          });
        } else {
          if (setting.valueType !== entry.type) {
            throw new BadRequestException(
              `Incorrect value type for ${entry.key}.`,
            );
          }

          setting.settingValue = entry.value!;
          setting.updatedBy = actorId;
        }

        const saved = await settings.save(setting);

        await histories.save(
          histories.create({
            settingId: saved.id,
            actionType: isNew
              ? SettingActionType.CREATE
              : SettingActionType.UPDATE,
            oldValue,
            newValue: saved.settingValue,
            changedBy: actorId,
            changeReason:
              dto.changeReason ?? 'Backup settings updated',
          }),
        );

        results.push(saved);
      }

      return results;
    });
  }
}
