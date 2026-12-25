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

import { UpdateFeatureSettingsDto } from '../dto/update-feature-settings.dto.js';
import { FEATURE_SETTING_KEYS } from '../common/constants/feature-settings.constants.js';

@Injectable()
export class FeatureSettingsService {
  constructor(
    private readonly dataSource: DataSource,
  ) {}

  async getFeatureSettings() {
    return this.dataSource.getRepository(SystemSetting).find({
      where: {
        category: SettingCategory.SYSTEM,
        settingKey: In([...FEATURE_SETTING_KEYS] as string[]),
        isActive: true,
      },
      order: {
        settingKey: 'ASC',
      },
    });
  }

  async isFeatureEnabled(featureKey: string): Promise<boolean> {
    if (!FEATURE_SETTING_KEYS.includes(featureKey as any)) {
      throw new BadRequestException(
        `Unknown feature key: ${featureKey}`,
      );
    }

    const setting = await this.dataSource.getRepository(SystemSetting).findOne({
      where: {
        settingKey: featureKey,
        category: SettingCategory.SYSTEM,
        isActive: true,
      },
    });

    return (setting?.settingValue as boolean) ?? false;
  }

  async updateFeatureSettings(
    dto: UpdateFeatureSettingsDto,
    actorId: string,
  ) {
    const entries = Object.entries(dto.features).map(([key, value]) => ({
      key,
      value,
      type: SettingValueType.BOOLEAN,
    }));

    if (entries.length === 0) {
      throw new BadRequestException(
        'At least one feature setting must be provided.',
      );
    }

    // Validate all keys are known
    for (const entry of entries) {
      if (!FEATURE_SETTING_KEYS.includes(entry.key as any)) {
        throw new BadRequestException(
          `Unknown feature key: ${entry.key}`,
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
            description: `Feature flag: ${entry.key}`,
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
              dto.changeReason ?? 'Feature settings updated',
          }),
        );

        results.push(saved);
      }

      return results;
    });
  }
}
