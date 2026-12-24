import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, IsNull, Repository } from 'typeorm';

import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { getRequestInfo } from '../../common/request-info.js';
import type { SettingsCacheService } from './cache/settings-cache.service.js';
import { SystemSetting } from './entities/system-setting.entity.js';
import { SystemSettingHistory } from './entities/system-setting-history.entity.js';
import { SettingHistoryAction } from './entities/system-setting-history.entity.js';
import { SettingCategory } from './enums/setting-category.enum.js';
import { SettingValueType } from './enums/setting-value-type.enum.js';
import type {
  CreateSystemSettingDto,
  UpdateSystemSettingDto,
  QuerySystemSettingsDto,
  UpdateCategorySettingsDto,
} from './dto/index.js';

type SettingValue =
  | string
  | number
  | boolean
  | Record<string, unknown>
  | null;

const SENSITIVE_KEY_FRAGMENTS = [
  'secret',
  'key',
  'password',
  'token',
  'credential',
  'private',
];

const REDACTED_VALUE = '[REDACTED]';

function isSensitiveSettingKey(settingKey: string): boolean {
  const normalized = settingKey.toLowerCase();

  return SENSITIVE_KEY_FRAGMENTS.some((fragment) =>
    normalized.includes(fragment),
  );
}

function maskSensitiveValue(
  settingKey: string,
  value: unknown,
): SettingValue {
  if (!isSensitiveSettingKey(settingKey)) {
    return value as SettingValue;
  }

  return REDACTED_VALUE;
}

function validateValueType(
  valueType: SettingValueType,
  value: unknown,
): void {
  if (value === null || value === undefined) {
    return;
  }

  switch (valueType) {
    case SettingValueType.STRING:
      if (typeof value !== 'string') {
        throw new BadRequestException(
          'Setting value must be a string for value_type STRING.',
        );
      }
      break;
    case SettingValueType.NUMBER:
      if (typeof value !== 'number' || Number.isNaN(value)) {
        throw new BadRequestException(
          'Setting value must be a number for value_type NUMBER.',
        );
      }
      break;
    case SettingValueType.BOOLEAN:
      if (typeof value !== 'boolean') {
        throw new BadRequestException(
          'Setting value must be a boolean for value_type BOOLEAN.',
        );
      }
      break;
    case SettingValueType.OBJECT:
      if (
        typeof value !== 'object' ||
        value === null ||
        Array.isArray(value)
      ) {
        throw new BadRequestException(
          'Setting value must be an object for value_type OBJECT.',
        );
      }
      break;
    case SettingValueType.ARRAY:
      if (!Array.isArray(value)) {
        throw new BadRequestException(
          'Setting value must be an array for value_type ARRAY.',
        );
      }
      break;
  }
}

export interface PaginatedSettings {
  data: SystemSetting[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

type AuditRequestInfo = {
  ipAddress?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
};

@Injectable()
export class SettingsService {
  constructor(
    @InjectRepository(SystemSetting)
    private readonly settingRepository: Repository<SystemSetting>,
    @InjectRepository(SystemSettingHistory)
    private readonly historyRepository: Repository<SystemSettingHistory>,
    private readonly dataSource: DataSource,
    private readonly auditLogsService: AuditLogsService,
    @Inject('SETTINGS_CACHE_SERVICE')
    private readonly cacheService: SettingsCacheService,
  ) {}

  async create(
    dto: CreateSystemSettingDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo,
  ): Promise<SystemSetting> {
    const category = dto.category;
    const settingKey = dto.settingKey.trim();

    if (!settingKey) {
      throw new BadRequestException('Setting key cannot be empty.');
    }

    if (!isValidSettingCategory(category)) {
      throw new BadRequestException(
        `Invalid setting category: ${category}.`,
      );
    }

    const existing = await this.settingRepository.findOne({
      where: { settingKey },
    });

    if (existing) {
      throw new BadRequestException(
        `Setting with key "${settingKey}" already exists.`,
      );
    }

    validateValueType(dto.valueType, dto.settingValue);

    return this.dataSource.transaction(async (manager) => {
      const setting = manager.create(SystemSetting, {
        category,
        settingKey,
        settingValue: (dto.settingValue ?? null) as SettingValue,
        valueType: dto.valueType,
        description: dto.description ?? null,
        isPublic: dto.isPublic ?? false,
        isActive: dto.isActive ?? true,
        createdBy: actorUserId,
        updatedBy: actorUserId,
      });

      const savedSetting = await manager.save(SystemSetting, setting);

      await manager.save(SystemSettingHistory, {
        settingId: savedSetting.id,
        actionType: SettingHistoryAction.CREATE,
        oldValue: null,
        newValue: maskSensitiveValue(settingKey, dto.settingValue),
        changedBy: actorUserId,
        changeReason: 'Initial setting creation.',
      });

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'settings.create',
          entityType: 'system_setting',
          entityId: savedSetting.id,
          description: `Created setting "${settingKey}" in category "${category}".`,
          newValues: {
            category,
            settingKey,
            valueType: dto.valueType,
            isPublic: dto.isPublic,
            isActive: dto.isActive,
          },
          ipAddress: requestInfo.ipAddress,
          userAgent: requestInfo.userAgent,
          requestId: requestInfo.requestId,
        },
        manager,
      );

      await this.cacheService.set(
        `setting:${savedSetting.id}`,
        savedSetting,
      );
      await this.cacheService.delPattern(`category:${category}`);
      await this.cacheService.del('settings:all');

      return savedSetting;
    });
  }

  async findAll(
    query: QuerySystemSettingsDto,
  ): Promise<PaginatedSettings> {
    const {
      category,
      search,
      isPublic,
      isActive,
      createdBy,
      sortBy = 'createdAt',
      sortOrder = 'DESC',
      limit = 10,
      offset = 0,
    } = query;

    const queryBuilder = this.settingRepository
      .createQueryBuilder('setting')
      .leftJoinAndSelect('setting.creator', 'creator')
      .leftJoinAndSelect('setting.updater', 'updater');

    if (category) {
      queryBuilder.andWhere('setting.category = :category', {
        category,
      });
    }

    if (search) {
      queryBuilder.andWhere(
        '(setting.settingKey ILIKE :search OR setting.description ILIKE :search)',
        { search: `%${search}%` },
      );
    }

    if (isPublic !== undefined) {
      queryBuilder.andWhere('setting.isPublic = :isPublic', { isPublic });
    }

    if (isActive !== undefined) {
      queryBuilder.andWhere('setting.isActive = :isActive', { isActive });
    }

    if (createdBy) {
      queryBuilder.andWhere('setting.createdBy = :createdBy', { createdBy });
    }

    queryBuilder.andWhere('setting.deletedAt IS NULL');

    queryBuilder
      .orderBy(`setting.${sortBy}`, sortOrder)
      .skip(offset)
      .take(limit);

    const [data, total] = await queryBuilder.getManyAndCount();

    return {
      data,
      total,
      page: Math.floor(offset / limit) + 1,
      limit,
      totalPages: Math.ceil(total / limit),
    };
  }

  async findOne(id: string): Promise<SystemSetting> {
    const setting = await this.settingRepository.findOne({
      where: { id, deletedAt: IsNull() },
      relations: { creator: true, updater: true },
    });

    if (!setting) {
      throw new NotFoundException(`Setting with ID "${id}" not found.`);
    }

    return setting;
  }

  async update(
    id: string,
    dto: UpdateSystemSettingDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo,
  ): Promise<SystemSetting> {
    return this.dataSource.transaction(async (manager) => {
      const setting = await manager.findOne(SystemSetting, {
        where: { id, deletedAt: IsNull() },
      });

      if (!setting) {
        throw new NotFoundException(`Setting with ID "${id}" not found.`);
      }

      const oldValue = setting.settingValue;
      const newValue = dto.settingValue ?? oldValue;
      const newValueType = dto.valueType ?? setting.valueType;

      if (dto.settingValue !== undefined) {
        validateValueType(newValueType, dto.settingValue);
      }

      if (dto.settingKey !== undefined && dto.settingKey !== setting.settingKey) {
        const trimmedKey = dto.settingKey.trim();

        if (!trimmedKey) {
          throw new BadRequestException('Setting key cannot be empty.');
        }

        const existing = await manager.findOne(SystemSetting, {
          where: { settingKey: trimmedKey },
        });

        if (existing && existing.id !== id) {
          throw new BadRequestException(
            `Setting with key "${trimmedKey}" already exists.`,
          );
        }

        setting.settingKey = trimmedKey;
      }

      if (dto.settingValue !== undefined) {
        setting.settingValue = (dto.settingValue ?? null) as SettingValue;
      }

      if (dto.valueType !== undefined) {
        setting.valueType = dto.valueType;
      }

      if (dto.description !== undefined) {
        setting.description = dto.description;
      }

      if (dto.isPublic !== undefined) {
        setting.isPublic = dto.isPublic;
      }

      if (dto.isActive !== undefined) {
        setting.isActive = dto.isActive;
      }

      setting.updatedBy = actorUserId;

      const savedSetting = await manager.save(SystemSetting, setting);

      await manager.save(SystemSettingHistory, {
        settingId: savedSetting.id,
        actionType: SettingHistoryAction.UPDATE,
        oldValue: maskSensitiveValue(setting.settingKey, oldValue),
        newValue: maskSensitiveValue(setting.settingKey, newValue),
        changedBy: actorUserId,
        changeReason: dto.description ?? 'Setting updated.',
      });

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'settings.update',
          entityType: 'system_setting',
          entityId: savedSetting.id,
          description: `Updated setting "${setting.settingKey}".`,
          oldValues: {
            settingKey: setting.settingKey,
            settingValue: oldValue,
            valueType: setting.valueType,
            isPublic: setting.isPublic,
            isActive: setting.isActive,
          },
          newValues: {
            settingKey: setting.settingKey,
            settingValue: newValue,
            valueType: newValueType,
            isPublic: setting.isPublic,
            isActive: setting.isActive,
          },
          ipAddress: requestInfo.ipAddress,
          userAgent: requestInfo.userAgent,
          requestId: requestInfo.requestId,
        },
        manager,
      );

      await this.cacheService.del(`setting:${id}`);
      await this.cacheService.delPattern(`category:${setting.category}`);
      await this.cacheService.del('settings:all');

      return savedSetting;
    });
  }

  async deactivate(
    id: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo,
  ): Promise<SystemSetting> {
    return this.dataSource.transaction(async (manager) => {
      const setting = await manager.findOne(SystemSetting, {
        where: { id, deletedAt: IsNull() },
      });

      if (!setting) {
        throw new NotFoundException(`Setting with ID "${id}" not found.`);
      }

      setting.deletedAt = new Date();
      setting.isActive = false;
      setting.updatedBy = actorUserId;

      const savedSetting = await manager.save(SystemSetting, setting);

      await manager.save(SystemSettingHistory, {
        settingId: savedSetting.id,
        actionType: SettingHistoryAction.DEACTIVATE,
        oldValue: maskSensitiveValue(
          setting.settingKey,
          setting.settingValue,
        ),
        newValue: null,
        changedBy: actorUserId,
        changeReason: 'Setting deactivated (soft delete).',
      });

      await this.auditLogsService.record(
        {
          actorUserId,
          action: 'settings.deactivate',
          entityType: 'system_setting',
          entityId: savedSetting.id,
          description: `Deactivated setting "${setting.settingKey}".`,
          oldValues: {
            settingKey: setting.settingKey,
            isActive: true,
          },
          newValues: {
            settingKey: setting.settingKey,
            isActive: false,
          },
          ipAddress: requestInfo.ipAddress,
          userAgent: requestInfo.userAgent,
          requestId: requestInfo.requestId,
        },
        manager,
      );

      await this.cacheService.del(`setting:${id}`);
      await this.cacheService.delPattern(`category:${setting.category}`);
      await this.cacheService.del('settings:all');

      return savedSetting;
    });
  }

  async findByCategory(category: string): Promise<SystemSetting[]> {
    const cacheKey = `category:${category}`;

    const cached = await this.cacheService.get<SystemSetting[]>(cacheKey);

    if (cached) {
      return cached;
    }

    const settings = await this.settingRepository.find({
      where: {
        category: category as SettingCategory,
        isActive: true,
        deletedAt: IsNull(),
      },
      order: { settingKey: 'ASC' },
      relations: { creator: true, updater: true },
    });

    await this.cacheService.set(cacheKey, settings);

    return settings;
  }

  async updateCategorySettings(
    category: string,
    dto: UpdateCategorySettingsDto,
    actorUserId: string,
    requestInfo: AuditRequestInfo,
  ): Promise<SystemSetting[]> {
    return this.dataSource.transaction(async (manager) => {
      const savedSettings: SystemSetting[] = [];

      for (const item of dto.settings) {
        const valueType = (item.valueType ??
          SettingValueType.STRING) as SettingValueType;

        validateValueType(valueType, item.settingValue);

        const existing = await manager.findOne(SystemSetting, {
          where: { settingKey: item.settingKey, deletedAt: IsNull() },
        });

        if (existing) {
          const oldValue = existing.settingValue;

          existing.settingValue = (item.settingValue ?? null) as SettingValue;
          existing.valueType = valueType;
          existing.description = item.description ?? existing.description;
          existing.updatedBy = actorUserId;

          const saved = await manager.save(SystemSetting, existing);

          await manager.save(SystemSettingHistory, {
            settingId: saved.id,
            actionType: SettingHistoryAction.UPDATE,
            oldValue: maskSensitiveValue(item.settingKey, oldValue),
            newValue: maskSensitiveValue(item.settingKey, item.settingValue),
            changedBy: actorUserId,
            changeReason:
              dto.changeReason ?? 'Bulk category settings update.',
          });

          savedSettings.push(saved);
        } else {
          const setting = manager.create(SystemSetting, {
            category: category as SettingCategory,
            settingKey: item.settingKey,
            settingValue: (item.settingValue ?? null) as SettingValue,
            valueType,
            description: item.description ?? null,
            isPublic: false,
            isActive: true,
            createdBy: actorUserId,
            updatedBy: actorUserId,
          });

          const saved = await manager.save(SystemSetting, setting);

          await manager.save(SystemSettingHistory, {
            settingId: saved.id,
            actionType: SettingHistoryAction.CREATE,
            oldValue: null,
            newValue: maskSensitiveValue(
              item.settingKey,
              item.settingValue,
            ),
            changedBy: actorUserId,
            changeReason:
              dto.changeReason ?? 'Bulk category settings creation.',
          });

          savedSettings.push(saved);
        }

        await this.auditLogsService.record(
          {
            actorUserId,
            action: 'settings.update',
            entityType: 'system_setting',
            entityId: savedSettings[savedSettings.length - 1].id,
            description: `Updated setting "${item.settingKey}" in category "${category}".`,
            newValues: {
              settingKey: item.settingKey,
              settingValue: item.settingValue,
              valueType: item.valueType,
            },
            ipAddress: requestInfo.ipAddress,
            userAgent: requestInfo.userAgent,
            requestId: requestInfo.requestId,
          },
          manager,
        );
      }

      await this.cacheService.delPattern(`category:${category}`);
      await this.cacheService.del('settings:all');

      for (const setting of savedSettings) {
        await this.cacheService.del(`setting:${setting.id}`);
      }

      return savedSettings;
    });
  }

  async findPublic(): Promise<SystemSetting[]> {
    const cacheKey = 'settings:public';

    const cached = await this.cacheService.get<SystemSetting[]>(cacheKey);

    if (cached) {
      return cached;
    }

    const settings = await this.settingRepository.find({
      where: {
        isPublic: true,
        isActive: true,
        deletedAt: IsNull(),
      },
      order: { category: 'ASC', settingKey: 'ASC' },
    });

    await this.cacheService.set(cacheKey, settings);

    return settings;
  }

  async findHistory(
    settingId: string,
  ): Promise<SystemSettingHistory[]> {
    return this.historyRepository.find({
      where: { settingId },
      order: { createdAt: 'DESC' },
      relations: { changedByUser: true },
    });
  }

  /**
   * Returns a setting with sensitive values masked for safe API exposure.
   */
  maskSensitive(setting: SystemSetting): SystemSetting {
    if (isSensitiveSettingKey(setting.settingKey)) {
      return {
        ...setting,
        settingValue: REDACTED_VALUE,
      };
    }

    return setting;
  }
}

function isValidSettingCategory(value: string): value is SettingCategory {
  return Object.values(SettingCategory).includes(
    value as SettingCategory,
  );
}
