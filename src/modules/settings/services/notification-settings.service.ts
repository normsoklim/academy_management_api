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

import { UpdateNotificationSettingsDto } from '../dto/update-notification-settings.dto.js';
import { NOTIFICATION_SETTINGS } from '../common/constants/notification-settings.constants.js';

@Injectable()
export class NotificationSettingsService {
  constructor(
    private readonly dataSource: DataSource,
  ) {}

  async getSettings() {
    return this.dataSource.getRepository(SystemSetting).find({
      where: {
        category: SettingCategory.NOTIFICATION,
        isActive: true,
      },
      order: {
        settingKey: 'ASC',
      },
    });
  }

  async updateSettings(
    dto: UpdateNotificationSettingsDto,
    actorId: string,
  ) {
    const entries = [
      {
        key: NOTIFICATION_SETTINGS.IN_APP_ENABLED,
        value: dto.inAppEnabled,
        type: SettingValueType.BOOLEAN,
      },
      {
        key: NOTIFICATION_SETTINGS.EMAIL_ENABLED,
        value: dto.emailEnabled,
        type: SettingValueType.BOOLEAN,
      },
      {
        key: NOTIFICATION_SETTINGS.SMS_ENABLED,
        value: dto.smsEnabled,
        type: SettingValueType.BOOLEAN,
      },
      {
        key: NOTIFICATION_SETTINGS.PUSH_ENABLED,
        value: dto.pushEnabled,
        type: SettingValueType.BOOLEAN,
      },
      {
        key: NOTIFICATION_SETTINGS.RETRY_LIMIT,
        value: dto.retryLimit,
        type: SettingValueType.NUMBER,
      },
      {
        key: NOTIFICATION_SETTINGS.RETENTION_DAYS,
        value: dto.retentionDays,
        type: SettingValueType.NUMBER,
      },
    ].filter((entry) => entry.value !== undefined);

    if (!entries.length) {
      throw new BadRequestException(
        'At least one notification setting is required.',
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
          setting.category !== SettingCategory.NOTIFICATION
        ) {
          throw new BadRequestException(
            `Setting ${entry.key} belongs to another category.`,
          );
        }

        const isNew = !setting;
        const oldValue = setting?.settingValue ?? null;

        if (!setting) {
          setting = settings.create({
            category: SettingCategory.NOTIFICATION,
            settingKey: entry.key,
            settingValue: entry.value!,
            valueType: entry.type,
            description: `Notification setting: ${entry.key}`,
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
              dto.changeReason ?? 'Notification settings updated',
          }),
        );

        results.push(saved);
      }

      return results;
    });
  }
}
