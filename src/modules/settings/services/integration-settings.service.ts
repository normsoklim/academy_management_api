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

import { UpdateIntegrationSettingsDto } from '../dto/update-integration-settings.dto.js';
import { INTEGRATION_SETTINGS } from '../common/constants/integration-settings.constants.js';

@Injectable()
export class IntegrationSettingsService {
  constructor(
    private readonly dataSource: DataSource,
  ) {}

  async getSettings() {
    return this.dataSource.getRepository(SystemSetting).find({
      where: {
        category: SettingCategory.INTEGRATION,
        isActive: true,
      },
      order: {
        settingKey: 'ASC',
      },
    });
  }

  async updateSettings(
    dto: UpdateIntegrationSettingsDto,
    actorId: string,
  ) {
    const entries = [
      {
        key: INTEGRATION_SETTINGS.GOOGLE_OAUTH_ENABLED,
        value: dto.googleOauthEnabled,
        type: SettingValueType.BOOLEAN,
      },
      {
        key: INTEGRATION_SETTINGS.MICROSOFT_OAUTH_ENABLED,
        value: dto.microsoftOauthEnabled,
        type: SettingValueType.BOOLEAN,
      },
      {
        key: INTEGRATION_SETTINGS.GOOGLE_LOGIN_ENABLED,
        value: dto.googleLoginEnabled,
        type: SettingValueType.BOOLEAN,
      },
      {
        key: INTEGRATION_SETTINGS.MICROSOFT_LOGIN_ENABLED,
        value: dto.microsoftLoginEnabled,
        type: SettingValueType.BOOLEAN,
      },
      {
        key: INTEGRATION_SETTINGS.GOOGLE_REGISTRATION_ENABLED,
        value: dto.googleRegistrationEnabled,
        type: SettingValueType.BOOLEAN,
      },
      {
        key: INTEGRATION_SETTINGS.MICROSOFT_REGISTRATION_ENABLED,
        value: dto.microsoftRegistrationEnabled,
        type: SettingValueType.BOOLEAN,
      },
      {
        key: INTEGRATION_SETTINGS.HEALTH_CHECK_ENABLED,
        value: dto.healthCheckEnabled,
        type: SettingValueType.BOOLEAN,
      },
    ].filter((entry) => entry.value !== undefined);

    if (entries.length === 0) {
      throw new BadRequestException(
        'At least one integration setting is required.',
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

        if (
          setting &&
          setting.category !== SettingCategory.INTEGRATION
        ) {
          throw new BadRequestException(
            `Setting ${entry.key} belongs to another category.`,
          );
        }

        const isNew = !setting;
        const oldValue = setting?.settingValue ?? null;

        if (!setting) {
          setting = settings.create({
            category: SettingCategory.INTEGRATION,
            settingKey: entry.key,
            settingValue: entry.value!,
            valueType: entry.type,
            description: `Integration setting: ${entry.key}`,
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
              dto.changeReason ?? 'Integration settings updated',
          }),
        );

        results.push(saved);
      }

      return results;
    });
  }
}
