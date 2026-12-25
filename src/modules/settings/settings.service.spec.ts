import {
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import type { EntityManager, Repository } from 'typeorm';

import { AuditLogsService } from '../audit-logs/audit-logs.service.js';
import { SystemSetting } from './entities/system-setting.entity.js';
import { SystemSettingHistory } from './entities/system-setting-history.entity.js';
import { SettingHistoryAction } from './entities/system-setting-history.entity.js';
import { SettingCategory } from './enums/setting-category.enum.js';
import { SettingValueType } from './enums/setting-value-type.enum.js';
import { SettingsService } from './settings.service.js';

const ACTOR_USER_ID = 'user-11111111-1111-1111-1111-111111111111';
const SETTING_ID = 'setting-11111111-1111-1111-1111-111111111111';

function buildSetting(overrides: Partial<SystemSetting> = {}): SystemSetting {
  return {
    id: SETTING_ID,
    category: SettingCategory.SYSTEM,
    settingKey: 'system.timezone',
    settingValue: 'Asia/Phnom_Penh',
    valueType: SettingValueType.STRING,
    description: 'System timezone',
    isPublic: true,
    isActive: true,
    createdBy: ACTOR_USER_ID,
    updatedBy: ACTOR_USER_ID,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    deletedAt: null,
    creator: null,
    updater: null,
    ...overrides,
  };
}

function buildHistory(overrides: Partial<SystemSettingHistory> = {}): SystemSettingHistory {
  return {
    id: 'history-11111111-1111-1111-1111-111111111111',
    settingId: SETTING_ID,
    actionType: SettingHistoryAction.UPDATE,
    oldValue: 'UTC',
    newValue: 'Asia/Phnom_Penh',
    changedBy: ACTOR_USER_ID,
    changeReason: 'Test change',
    createdAt: new Date('2026-01-02T00:00:00.000Z'),
    setting: undefined as never,
    changedByUser: null,
    ...overrides,
  };
}

function createMockRepository<T>() {
  return {
    findOne: vi.fn().mockResolvedValue(null),
    find: vi.fn().mockResolvedValue([]),
    create: vi.fn().mockImplementation((input: unknown) => input),
    save: vi.fn().mockImplementation((input: unknown) => input),
    createQueryBuilder: vi.fn(),
  } as unknown as Repository<T>;
}

function createMockCacheService() {
  return {
    get: vi.fn().mockResolvedValue(null),
    set: vi.fn().mockResolvedValue(undefined),
    del: vi.fn().mockResolvedValue(undefined),
    delPattern: vi.fn().mockResolvedValue(undefined),
  };
}

function createMockAuditLogsService() {
  return {
    record: vi.fn().mockResolvedValue({ id: 'audit-1' }),
  } as unknown as AuditLogsService;
}

function createService(overrides: {
  settingRepository?: Repository<SystemSetting>;
  historyRepository?: Repository<SystemSettingHistory>;
  cacheService?: ReturnType<typeof createMockCacheService>;
  auditLogsService?: AuditLogsService;
} = {}) {
  return new SettingsService(
    overrides.settingRepository ?? createMockRepository<SystemSetting>(),
    overrides.historyRepository ?? createMockRepository<SystemSettingHistory>(),
    {
      transaction: vi.fn(async (callback: (manager: EntityManager) => unknown) => {
        const manager = {
          getRepository: vi.fn((entityClass: unknown) => {
            if (entityClass === SystemSetting) {
              return overrides.settingRepository ?? createMockRepository<SystemSetting>();
            }
            if (entityClass === SystemSettingHistory) {
              return overrides.historyRepository ?? createMockRepository<SystemSettingHistory>();
            }
            return createMockRepository();
          }),
        } as unknown as EntityManager;
        return callback(manager);
      }),
    } as never,
    overrides.auditLogsService ?? createMockAuditLogsService(),
    overrides.cacheService ?? createMockCacheService(),
  );
}

describe('SettingsService', () => {
  describe('validateValueType (via create)', () => {
    it('rejects a non-string value for STRING type', async () => {
      const settingRepository = createMockRepository<SystemSetting>();
      settingRepository.findOne = vi.fn().mockResolvedValue(null);

      const service = createService({ settingRepository });

      await expect(
        service.create(
          {
            category: SettingCategory.SYSTEM,
            settingKey: 'system.timezone',
            settingValue: 123,
            valueType: SettingValueType.STRING,
          },
          ACTOR_USER_ID,
          { ipAddress: null, userAgent: null, requestId: null },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects a non-number value for NUMBER type', async () => {
      const settingRepository = createMockRepository<SystemSetting>();
      settingRepository.findOne = vi.fn().mockResolvedValue(null);

      const service = createService({ settingRepository });

      await expect(
        service.create(
          {
            category: SettingCategory.SECURITY,
            settingKey: 'security.max_login_attempts',
            settingValue: 'five',
            valueType: SettingValueType.NUMBER,
          },
          ACTOR_USER_ID,
          { ipAddress: null, userAgent: null, requestId: null },
        ),
      ).rejects.toThrow(BadRequestException);
    });

    it('rejects a non-boolean value for BOOLEAN type', async () => {
      const settingRepository = createMockRepository<SystemSetting>();
      settingRepository.findOne = vi.fn().mockResolvedValue(null);

      const service = createService({ settingRepository });

      await expect(
        service.create(
          {
            category: SettingCategory.NOTIFICATION,
            settingKey: 'notification.email_enabled',
            settingValue: 'yes',
            valueType: SettingValueType.BOOLEAN,
          },
          ACTOR_USER_ID,
          { ipAddress: null, userAgent: null, requestId: null },
        ),
      ).rejects.toThrow(BadRequestException);
    });
  });

  it('rejects duplicate setting keys on create', async () => {
    const existing = buildSetting();
    const settingRepository = createMockRepository<SystemSetting>();
    settingRepository.findOne = vi.fn().mockResolvedValue(existing);

    const service = createService({ settingRepository });

    await expect(
      service.create(
        {
          category: SettingCategory.SYSTEM,
          settingKey: 'system.timezone',
          settingValue: 'Asia/Phnom_Penh',
          valueType: SettingValueType.STRING,
        },
        ACTOR_USER_ID,
        { ipAddress: null, userAgent: null, requestId: null },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('creates a setting and records history and audit within a transaction', async () => {
    const settingRepository = createMockRepository<SystemSetting>();
    settingRepository.findOne = vi.fn().mockResolvedValue(null);
    const managerSettingRepository = createMockRepository<SystemSetting>();
    managerSettingRepository.save = vi.fn().mockResolvedValue(buildSetting());
    managerSettingRepository.create = vi.fn().mockImplementation((input: unknown) => input);

    const managerHistoryRepository = createMockRepository<SystemSettingHistory>();
    managerHistoryRepository.create = vi.fn().mockImplementation((input: unknown) => input);
    managerHistoryRepository.save = vi.fn().mockResolvedValue(buildHistory());

    const cacheService = createMockCacheService();
    const auditLogsService = createMockAuditLogsService();

    let capturedManager: EntityManager | null = null;

    const service = new SettingsService(
      settingRepository,
      createMockRepository<SystemSettingHistory>(),
      {
        transaction: vi.fn(async (callback: (manager: EntityManager) => unknown) => {
          const manager = {
            getRepository: vi.fn((entityClass: unknown) => {
              if (entityClass === SystemSetting) {
                return managerSettingRepository;
              }
              if (entityClass === SystemSettingHistory) {
                return managerHistoryRepository;
              }
              return createMockRepository();
            }),
            create: vi.fn((entityClass: unknown, input: unknown) => input),
            save: vi.fn((entityClass: unknown, input: unknown) => ({
              ...(input as object),
              id: SETTING_ID,
            })),
          } as unknown as EntityManager;
          capturedManager = manager;
          return callback(manager);
        }),
      } as never,
      auditLogsService,
      cacheService,
    );

    const result = await service.create(
      {
        category: SettingCategory.SYSTEM,
        settingKey: 'system.timezone',
        settingValue: 'Asia/Phnom_Penh',
        valueType: SettingValueType.STRING,
        description: 'System timezone',
        isPublic: true,
        isActive: true,
      },
      ACTOR_USER_ID,
      { ipAddress: '127.0.0.1', userAgent: 'test', requestId: 'req-1' },
    );

    expect(result).toBeDefined();
    expect(capturedManager).not.toBeNull();
    expect(auditLogsService.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'settings.create',
        actorUserId: ACTOR_USER_ID,
      }),
      expect.anything(),
    );
    expect(cacheService.set).toHaveBeenCalledWith(
      `setting:${SETTING_ID}`,
      expect.anything(),
    );
    expect(cacheService.delPattern).toHaveBeenCalledWith('category:SYSTEM');
  });

  it('masks sensitive setting values in responses', () => {
    const service = createService();

    const sensitiveSetting = buildSetting({
      settingKey: 'payment.aba_api_secret',
      settingValue: 'secret-value-123',
    });

    const masked = service.maskSensitive(sensitiveSetting);

    expect(masked.settingValue).toBe('[REDACTED]');
  });

  it('does not mask non-sensitive setting values', () => {
    const service = createService();

    const nonSensitiveSetting = buildSetting({
      settingKey: 'system.timezone',
      settingValue: 'Asia/Phnom_Penh',
    });

    const masked = service.maskSensitive(nonSensitiveSetting);

    expect(masked.settingValue).toBe('Asia/Phnom_Penh');
  });

  it('throws NotFoundException when finding a non-existent setting', async () => {
    const settingRepository = createMockRepository<SystemSetting>();
    settingRepository.findOne = vi.fn().mockResolvedValue(null);

    const service = createService({ settingRepository });

    await expect(
      service.findOne('non-existent-id'),
    ).rejects.toThrow(NotFoundException);
  });

  it('finds settings by category from cache when available', async () => {
    const cached = [buildSetting()];
    const cacheService = createMockCacheService();
    cacheService.get = vi.fn().mockResolvedValue(cached);

    const service = createService({ cacheService });

    const result = await service.findByCategory('SYSTEM');

    expect(result).toEqual(cached);
  });

  it('finds public settings from cache when available', async () => {
    const cached = [buildSetting()];
    const cacheService = createMockCacheService();
    cacheService.get = vi.fn().mockResolvedValue(cached);

    const service = createService({ cacheService });

    const result = await service.findPublic();

    expect(result).toEqual(cached);
  });
});
