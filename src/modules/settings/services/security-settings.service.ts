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

import { UpdateSecuritySettingsDto } from '../dto/update-security-settings.dto.js';
import { SECURITY_SETTINGS } from '../common/constants/security-settings.constants.js';

@Injectable()
export class SecuritySettingsService {
  constructor(
    private readonly dataSource: DataSource,
  ) {}

  async getSecuritySettings() {
    return this.dataSource.getRepository(SystemSetting).find({
      where: {
        category: SettingCategory.SECURITY,
        isActive: true,
      },
      order: {
        settingKey: 'ASC',
      },
    });
  }

  async updateSecuritySettings(
    dto: UpdateSecuritySettingsDto,
    actorId: string,
  ) {
    const entries = [
      {
        key: SECURITY_SETTINGS.PASSWORD_MIN_LENGTH,
        value: dto.passwordMinLength,
        type: SettingValueType.NUMBER,
      },
      {
        key: SECURITY_SETTINGS.PASSWORD_REQUIRE_UPPERCASE,
        value: dto.passwordRequireUppercase,
        type: SettingValueType.BOOLEAN,
      },
      {
        key: SECURITY_SETTINGS.PASSWORD_REQUIRE_LOWERCASE,
        value: dto.passwordRequireLowercase,
        type: SettingValueType.BOOLEAN,
      },
      {
        key: SECURITY_SETTINGS.PASSWORD_REQUIRE_NUMBER,
        value: dto.passwordRequireNumber,
        type: SettingValueType.BOOLEAN,
      },
      {
        key: SECURITY_SETTINGS.PASSWORD_REQUIRE_SPECIAL,
        value: dto.passwordRequireSpecial,
        type: SettingValueType.BOOLEAN,
      },
      {
        key: SECURITY_SETTINGS.PASSWORD_EXPIRY_DAYS,
        value: dto.passwordExpiryDays,
        type: SettingValueType.NUMBER,
      },
      {
        key: SECURITY_SETTINGS.MAX_LOGIN_ATTEMPTS,
        value: dto.maxLoginAttempts,
        type: SettingValueType.NUMBER,
      },
      {
        key: SECURITY_SETTINGS.LOCKOUT_DURATION_MINUTES,
        value: dto.lockoutDurationMinutes,
        type: SettingValueType.NUMBER,
      },
      {
        key: SECURITY_SETTINGS.SESSION_TIMEOUT_MINUTES,
        value: dto.sessionTimeoutMinutes,
        type: SettingValueType.NUMBER,
      },
      {
        key: SECURITY_SETTINGS.REFRESH_TOKEN_EXPIRY_DAYS,
        value: dto.refreshTokenExpiryDays,
        type: SettingValueType.NUMBER,
      },
      {
        key: SECURITY_SETTINGS.MFA_REQUIRED,
        value: dto.mfaRequired,
        type: SettingValueType.BOOLEAN,
      },
    ].filter((entry) => entry.value !== undefined);

    if (entries.length === 0) {
      throw new BadRequestException(
        'At least one security setting is required.',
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
          setting.category !== SettingCategory.SECURITY
        ) {
          throw new BadRequestException(
            `Setting ${entry.key} belongs to another category.`,
          );
        }

        const isNew = !setting;
        const oldValue = setting?.settingValue ?? null;

        if (!setting) {
          setting = settings.create({
            category: SettingCategory.SECURITY,
            settingKey: entry.key,
            settingValue: entry.value!,
            valueType: entry.type,
            description: `Security policy: ${entry.key}`,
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
              dto.changeReason ?? 'Security settings updated',
          }),
        );

        results.push(saved);
      }

      return results;
    });
  }

  async getEffectiveSecurityPolicy() {
    const settings = await this.getSecuritySettings();

    const values = new Map(
      settings.map((setting) => [
        setting.settingKey,
        setting.settingValue,
      ]),
    );

    return {
      passwordMinLength:
        (values.get(SECURITY_SETTINGS.PASSWORD_MIN_LENGTH) ??
          8) as number,
      passwordRequireUppercase:
        (values.get(SECURITY_SETTINGS.PASSWORD_REQUIRE_UPPERCASE) ??
          true) as boolean,
      passwordRequireLowercase:
        (values.get(SECURITY_SETTINGS.PASSWORD_REQUIRE_LOWERCASE) ??
          true) as boolean,
      passwordRequireNumber:
        (values.get(SECURITY_SETTINGS.PASSWORD_REQUIRE_NUMBER) ??
          true) as boolean,
      passwordRequireSpecial:
        (values.get(SECURITY_SETTINGS.PASSWORD_REQUIRE_SPECIAL) ??
          true) as boolean,
      passwordExpiryDays:
        (values.get(SECURITY_SETTINGS.PASSWORD_EXPIRY_DAYS) ??
          0) as number,
      maxLoginAttempts:
        (values.get(SECURITY_SETTINGS.MAX_LOGIN_ATTEMPTS) ??
          5) as number,
      lockoutDurationMinutes:
        (values.get(SECURITY_SETTINGS.LOCKOUT_DURATION_MINUTES) ??
          15) as number,
      sessionTimeoutMinutes:
        (values.get(SECURITY_SETTINGS.SESSION_TIMEOUT_MINUTES) ??
          30) as number,
      refreshTokenExpiryDays:
        (values.get(SECURITY_SETTINGS.REFRESH_TOKEN_EXPIRY_DAYS) ??
          7) as number,
      mfaRequired:
        (values.get(SECURITY_SETTINGS.MFA_REQUIRED) ?? false) as boolean,
    };
  }
}
