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

import { UpdateAcademicSettingsDto } from '../dto/update-academic-settings.dto.js';
import { ACADEMIC_SETTINGS } from '../common/constants/academic-settings.constants.js';

@Injectable()
export class AcademicSettingsService {
  constructor(
    private readonly dataSource: DataSource,
  ) {}

  async getAcademicSettings() {
    return this.dataSource.getRepository(SystemSetting).find({
      where: {
        category: SettingCategory.ACADEMIC,
        isActive: true,
      },
      order: {
        settingKey: 'ASC',
      },
    });
  }

  async updateAcademicSettings(
    dto: UpdateAcademicSettingsDto,
    actorId: string,
  ) {
    const entries = [
      {
        key: ACADEMIC_SETTINGS.DEFAULT_YEAR_ID,
        value: dto.defaultYearId,
        type: SettingValueType.STRING,
      },
      {
        key: ACADEMIC_SETTINGS.DEFAULT_SEMESTER_ID,
        value: dto.defaultSemesterId,
        type: SettingValueType.STRING,
      },
      {
        key: ACADEMIC_SETTINGS.YEAR_START_MONTH,
        value: dto.yearStartMonth,
        type: SettingValueType.NUMBER,
      },
      {
        key: ACADEMIC_SETTINGS.SEMESTER_COUNT,
        value: dto.semesterCount,
        type: SettingValueType.NUMBER,
      },
      {
        key: ACADEMIC_SETTINGS.ALLOW_ENROLLMENT,
        value: dto.allowEnrollment,
        type: SettingValueType.BOOLEAN,
      },
      {
        key: ACADEMIC_SETTINGS.CALENDAR_CONFIG,
        value: dto.calendarConfig,
        type: SettingValueType.OBJECT,
      },
    ].filter((entry) => entry.value !== undefined);

    if (entries.length === 0) {
      throw new BadRequestException(
        'At least one academic setting must be provided.',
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

        if (setting && setting.category !== SettingCategory.ACADEMIC) {
          throw new BadRequestException(
            `Setting key ${entry.key} belongs to another category.`,
          );
        }

        const isNew = !setting;
        const oldValue = setting?.settingValue ?? null;

        if (!setting) {
          setting = settingRepository.create({
            category: SettingCategory.ACADEMIC,
            settingKey: entry.key,
            settingValue: entry.value!,
            valueType: entry.type,
            description: `Academic configuration: ${entry.key}`,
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
            changeReason: dto.changeReason ?? 'Academic settings updated',
          }),
        );

        results.push(saved);
      }

      return results;
    });
  }
}
