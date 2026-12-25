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

import { UpdatePaymentSettingsDto } from '../dto/update-payment-settings.dto.js';
import { UpdateStorageSettingsDto } from '../dto/update-storage-settings.dto.js';

import { PAYMENT_SETTINGS } from '../common/constants/payment-settings.constants.js';
import { STORAGE_SETTINGS } from '../common/constants/storage-settings.constants.js';

@Injectable()
export class PaymentStorageSettingsService {
  constructor(
    private readonly dataSource: DataSource,
  ) {}

  async getSettings(category: SettingCategory.PAYMENT | SettingCategory.STORAGE) {
    return this.dataSource.getRepository(SystemSetting).find({
      where: {
        category,
        isActive: true,
      },
      order: {
        settingKey: 'ASC',
      },
    });
  }

  async updateSettings(
    category: SettingCategory.PAYMENT | SettingCategory.STORAGE,
    entries: Array<{
      key: string;
      value: unknown;
      type: SettingValueType;
    }>,
    actorId: string,
    changeReason?: string,
  ) {
    if (entries.length === 0) {
      throw new BadRequestException(
        'At least one setting must be provided.',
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

        if (setting && setting.category !== category) {
          throw new BadRequestException(
            `Setting ${entry.key} belongs to another category.`,
          );
        }

        const isNew = !setting;
        const oldValue = setting?.settingValue ?? null;

        if (!setting) {
          setting = settings.create({
            category,
            settingKey: entry.key,
            settingValue: entry.value as
              | string
              | number
              | boolean
              | Record<string, unknown>
              | null,
            valueType: entry.type,
            description: `${category} configuration: ${entry.key}`,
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

          setting.settingValue = entry.value as
            | string
            | number
            | boolean
            | Record<string, unknown>
            | null;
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
              changeReason ?? `${category} settings updated`,
          }),
        );

        results.push(saved);
      }

      return results;
    });
  }

  async updatePaymentSettings(
    dto: UpdatePaymentSettingsDto,
    actorId: string,
  ) {
    const entries = [
      {
        key: PAYMENT_SETTINGS.ABA_PAYWAY_ENABLED,
        value: dto.abaPaywayEnabled,
        type: SettingValueType.BOOLEAN,
      },
      {
        key: PAYMENT_SETTINGS.BAKONG_ENABLED,
        value: dto.bakongEnabled,
        type: SettingValueType.BOOLEAN,
      },
      {
        key: PAYMENT_SETTINGS.ENVIRONMENT,
        value: dto.environment,
        type: SettingValueType.STRING,
      },
      {
        key: PAYMENT_SETTINGS.DEFAULT_CURRENCY,
        value: dto.defaultCurrency,
        type: SettingValueType.STRING,
      },
      {
        key: PAYMENT_SETTINGS.QR_EXPIRY_MINUTES,
        value: dto.qrExpiryMinutes,
        type: SettingValueType.NUMBER,
      },
    ].filter((entry) => entry.value !== undefined);

    return this.updateSettings(
      SettingCategory.PAYMENT,
      entries,
      actorId,
      dto.changeReason,
    );
  }

  async updateStorageSettings(
    dto: UpdateStorageSettingsDto,
    actorId: string,
  ) {
    const entries = [
      {
        key: STORAGE_SETTINGS.PROVIDER,
        value: dto.provider,
        type: SettingValueType.STRING,
      },
      {
        key: STORAGE_SETTINGS.MAX_FILE_SIZE_MB,
        value: dto.maxFileSizeMb,
        type: SettingValueType.NUMBER,
      },
      {
        key: STORAGE_SETTINGS.ALLOWED_MIME_TYPES,
        value: dto.allowedMimeTypes,
        type: SettingValueType.ARRAY,
      },
      {
        key: STORAGE_SETTINGS.PRIVATE_BY_DEFAULT,
        value: dto.privateByDefault,
        type: SettingValueType.BOOLEAN,
      },
      {
        key: STORAGE_SETTINGS.ALLOW_PUBLIC_FILES,
        value: dto.allowPublicFiles,
        type: SettingValueType.BOOLEAN,
      },
    ].filter((entry) => entry.value !== undefined);

    return this.updateSettings(
      SettingCategory.STORAGE,
      entries,
      actorId,
      dto.changeReason,
    );
  }
}
