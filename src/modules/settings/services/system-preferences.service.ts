import {
  BadRequestException,
  Injectable,
} from '@nestjs/common';
import { DataSource } from 'typeorm';

import { SystemSetting } from '../entities/system-setting.entity.js';
import { SystemSettingHistory } from '../entities/system-setting-history.entity.js';

import { SettingCategory } from '../enums/setting-category.enum.js';
import { SettingValueType } from '../enums/setting-value-type.enum.js';
import { SettingActionType } from '../common/enums/setting-action-type.enum.js';

import { UpdateSystemPreferencesDto } from '../dto/update-system-preferences.dto.js';

import { validateTimezone } from '../common/utils/timezone.util.js';

@Injectable()
export class SystemPreferencesService {
  constructor(
    private readonly dataSource: DataSource,
  ) {}

  async getPreferences() {
    return this.dataSource.getRepository(SystemSetting).find({
      where: {
        category: SettingCategory.SYSTEM,
        isActive: true,
      },
      order: {
        settingKey: 'ASC',
      },
    });
  }

  async updatePreferences(
    dto: UpdateSystemPreferencesDto,
    actorId: string,
  ) {
    if (dto.timezone) {
      validateTimezone(dto.timezone);
    }

    const entries = [
      {
        key: 'system.timezone',
        value: dto.timezone,
        type: SettingValueType.STRING,
      },
      {
        key: 'system.language',
        value: dto.language,
        type: SettingValueType.STRING,
      },
      {
        key: 'system.date_format',
        value: dto.dateFormat,
        type: SettingValueType.STRING,
      },
      {
        key: 'system.time_format',
        value: dto.timeFormat,
        type: SettingValueType.STRING,
      },
      {
        key: 'system.currency',
        value: dto.currency,
        type: SettingValueType.STRING,
      },
      {
        key: 'system.number_format',
        value: dto.numberFormat,
        type: SettingValueType.STRING,
      },
      {
        key: 'system.default_page_size',
        value: dto.defaultPageSize,
        type: SettingValueType.NUMBER,
      },
    ].filter((entry) => entry.value !== undefined);

    if (entries.length === 0) {
      throw new BadRequestException(
        'At least one system preference must be provided.',
      );
    }

    return this.dataSource.transaction(async (manager) => {
      const settingRepository = manager.getRepository(SystemSetting);
      const historyRepository = manager.getRepository(SystemSettingHistory);

      const results = [];

      for (const entry of entries) {
        let setting = await settingRepository.findOne({
          where: {
            settingKey: entry.key,
          },
        });

        if (setting && setting.category !== SettingCategory.SYSTEM) {
          throw new BadRequestException(
            `Setting ${entry.key} belongs to another category.`,
          );
        }

        const isNew = !setting;
        const oldValue = setting?.settingValue ?? null;

        if (!setting) {
          setting = settingRepository.create({
            category: SettingCategory.SYSTEM,
            settingKey: entry.key,
            settingValue: entry.value!,
            valueType: entry.type,
            description: `System preference: ${entry.key}`,
            isPublic: false,
            isActive: true,
            createdBy: actorId,
            updatedBy: actorId,
          });
        } else {
          if (setting.valueType !== entry.type) {
            throw new BadRequestException(
              `Unexpected value type for ${entry.key}.`,
            );
          }

          setting.settingValue = entry.value!;
          setting.updatedBy = actorId;
        }

        const saved = await settingRepository.save(setting);

        await historyRepository.save(
          historyRepository.create({
            settingId: saved.id,
            actionType: isNew
              ? SettingActionType.CREATE
              : SettingActionType.UPDATE,
            oldValue,
            newValue: saved.settingValue,
            changedBy: actorId,
            changeReason:
              dto.changeReason ?? 'System preferences updated',
          }),
        );

        results.push(saved);
      }

      return results;
    });
  }
}
