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

import { UpdateMaintenanceSettingsDto } from '../dto/update-maintenance-settings.dto.js';
import { MAINTENANCE_SETTINGS } from '../common/constants/maintenance-settings.constants.js';

@Injectable()
export class MaintenanceSettingsService {
  constructor(
    private readonly dataSource: DataSource,
  ) {}

  async getMaintenanceSettings() {
    return this.dataSource.getRepository(SystemSetting).find({
      where: {
        category: SettingCategory.SYSTEM,
        settingKey: In(Object.values(MAINTENANCE_SETTINGS)),
        isActive: true,
      },
      order: {
        settingKey: 'ASC',
      },
    });
  }

  async getPublicMaintenanceStatus() {
    const settings = await this.getMaintenanceSettings();
    const values = new Map(
      settings.map((setting) => [setting.settingKey, setting.settingValue]),
    );

    return {
      maintenanceEnabled:
        (values.get(MAINTENANCE_SETTINGS.ENABLED) ?? false) as boolean,
      message: (values.get(MAINTENANCE_SETTINGS.MESSAGE) ??
        'System maintenance is in progress.') as string,
      startAt: (values.get(MAINTENANCE_SETTINGS.START_AT) ?? null) as
        | string
        | null,
      endAt: (values.get(MAINTENANCE_SETTINGS.END_AT) ?? null) as
        | string
        | null,
    };
  }

  async updateMaintenanceSettings(
    dto: UpdateMaintenanceSettingsDto,
    actorId: string,
  ) {
    const entries = [
      {
        key: MAINTENANCE_SETTINGS.ENABLED,
        value: dto.enabled,
        type: SettingValueType.BOOLEAN,
      },
      {
        key: MAINTENANCE_SETTINGS.MESSAGE,
        value: dto.message,
        type: SettingValueType.STRING,
      },
      {
        key: MAINTENANCE_SETTINGS.START_AT,
        value: dto.startAt,
        type: SettingValueType.STRING,
      },
      {
        key: MAINTENANCE_SETTINGS.END_AT,
        value: dto.endAt,
        type: SettingValueType.STRING,
      },
      {
        key: MAINTENANCE_SETTINGS.ALLOW_ADMIN_ACCESS,
        value: dto.allowAdminAccess,
        type: SettingValueType.BOOLEAN,
      },
      {
        key: MAINTENANCE_SETTINGS.ALLOW_HEALTH_CHECKS,
        value: dto.allowHealthChecks,
        type: SettingValueType.BOOLEAN,
      },
    ].filter((entry) => entry.value !== undefined);

    if (entries.length === 0) {
      throw new BadRequestException(
        'At least one maintenance setting must be provided.',
      );
    }

    // Validate start/end timestamps
    const startAtEntry = entries.find(
      (e) => e.key === MAINTENANCE_SETTINGS.START_AT,
    );
    const endAtEntry = entries.find(
      (e) => e.key === MAINTENANCE_SETTINGS.END_AT,
    );

    if (startAtEntry && endAtEntry) {
      const startDate = new Date(startAtEntry.value as string);
      const endDate = new Date(endAtEntry.value as string);
      if (endDate <= startDate) {
        throw new BadRequestException(
          'endAt must be later than startAt.',
        );
      }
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
            description: `Maintenance setting: ${entry.key}`,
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
              dto.changeReason ?? 'Maintenance settings updated',
          }),
        );

        results.push(saved);
      }

      return results;
    });
  }
}
