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

import { UpdateEmailSettingsDto } from '../dto/update-email-settings.dto.js';
import { EMAIL_SETTINGS } from '../common/constants/email-settings.constants.js';

@Injectable()
export class EmailSettingsService {
  constructor(
    private readonly dataSource: DataSource,
  ) {}

  async getSettings() {
    return this.dataSource.getRepository(SystemSetting).find({
      where: {
        category: SettingCategory.EMAIL,
        isActive: true,
      },
      order: {
        settingKey: 'ASC',
      },
    });
  }

  async updateSettings(
    dto: UpdateEmailSettingsDto,
    actorId: string,
  ) {
    const entries = [
      {
        key: EMAIL_SETTINGS.ENABLED,
        value: dto.enabled,
        type: SettingValueType.BOOLEAN,
      },
      {
        key: EMAIL_SETTINGS.PROVIDER,
        value: dto.provider,
        type: SettingValueType.STRING,
      },
      {
        key: EMAIL_SETTINGS.SENDER_NAME,
        value: dto.senderName,
        type: SettingValueType.STRING,
      },
      {
        key: EMAIL_SETTINGS.SENDER_ADDRESS,
        value: dto.senderAddress,
        type: SettingValueType.STRING,
      },
      {
        key: EMAIL_SETTINGS.REPLY_TO,
        value: dto.replyTo,
        type: SettingValueType.STRING,
      },
      {
        key: EMAIL_SETTINGS.REQUIRE_VERIFICATION,
        value: dto.requireVerification,
        type: SettingValueType.BOOLEAN,
      },
    ].filter((entry) => entry.value !== undefined);

    if (!entries.length) {
      throw new BadRequestException(
        'At least one email setting is required.',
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

        if (setting && setting.category !== SettingCategory.EMAIL) {
          throw new BadRequestException(
            `Setting ${entry.key} belongs to another category.`,
          );
        }

        const isNew = !setting;
        const oldValue = setting?.settingValue ?? null;

        if (!setting) {
          setting = settings.create({
            category: SettingCategory.EMAIL,
            settingKey: entry.key,
            settingValue: entry.value!,
            valueType: entry.type,
            description: `Email setting: ${entry.key}`,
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
            changeReason: dto.changeReason ?? 'Email settings updated',
          }),
        );

        results.push(saved);
      }

      return results;
    });
  }
}
