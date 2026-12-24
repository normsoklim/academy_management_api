import type { EntityManager } from 'typeorm';

import { SystemSetting } from '../../modules/settings/entities/system-setting.entity.js';
import { SettingCategory } from '../../modules/settings/enums/setting-category.enum.js';
import { SettingValueType } from '../../modules/settings/enums/setting-value-type.enum.js';

const DEFAULT_SETTINGS: Array<{
  category: SettingCategory;
  settingKey: string;
  settingValue: unknown;
  valueType: SettingValueType;
  description: string | null;
  isPublic: boolean;
}> = [
  {
    category: SettingCategory.GENERAL,
    settingKey: 'academy.name',
    settingValue: 'A&A Academy',
    valueType: SettingValueType.STRING,
    description: 'Academy display name',
    isPublic: true,
  },
  {
    category: SettingCategory.GENERAL,
    settingKey: 'academy.email',
    settingValue: null,
    valueType: SettingValueType.STRING,
    description: 'Academy contact email address',
    isPublic: true,
  },
  {
    category: SettingCategory.SYSTEM,
    settingKey: 'system.timezone',
    settingValue: 'Asia/Phnom_Penh',
    valueType: SettingValueType.STRING,
    description: 'System default timezone',
    isPublic: true,
  },
  {
    category: SettingCategory.SYSTEM,
    settingKey: 'system.date_format',
    settingValue: 'DD/MM/YYYY',
    valueType: SettingValueType.STRING,
    description: 'System default date format',
    isPublic: true,
  },
  {
    category: SettingCategory.SYSTEM,
    settingKey: 'system.language',
    settingValue: 'en',
    valueType: SettingValueType.STRING,
    description: 'System default language',
    isPublic: true,
  },
  {
    category: SettingCategory.SYSTEM,
    settingKey: 'system.currency',
    settingValue: 'USD',
    valueType: SettingValueType.STRING,
    description: 'System default currency',
    isPublic: true,
  },
  {
    category: SettingCategory.SECURITY,
    settingKey: 'security.max_login_attempts',
    settingValue: 5,
    valueType: SettingValueType.NUMBER,
    description: 'Maximum failed login attempts before lockout',
    isPublic: false,
  },
  {
    category: SettingCategory.NOTIFICATION,
    settingKey: 'notification.email_enabled',
    settingValue: true,
    valueType: SettingValueType.BOOLEAN,
    description: 'Enable email notifications',
    isPublic: false,
  },
  {
    category: SettingCategory.NOTIFICATION,
    settingKey: 'notification.in_app_enabled',
    settingValue: true,
    valueType: SettingValueType.BOOLEAN,
    description: 'Enable in-app notifications',
    isPublic: false,
  },
  {
    category: SettingCategory.STORAGE,
    settingKey: 'storage.max_file_size_mb',
    settingValue: 20,
    valueType: SettingValueType.NUMBER,
    description: 'Maximum allowed file upload size in megabytes',
    isPublic: true,
  },
  {
    category: SettingCategory.STORAGE,
    settingKey: 'storage.allowed_file_types',
    settingValue: ['pdf', 'jpg', 'jpeg', 'png'],
    valueType: SettingValueType.ARRAY,
    description: 'Allowed file types for uploads',
    isPublic: true,
  },
  {
    category: SettingCategory.MAINTENANCE,
    settingKey: 'maintenance.mode_enabled',
    settingValue: false,
    valueType: SettingValueType.BOOLEAN,
    description: 'Enable maintenance mode',
    isPublic: true,
  },
  {
    category: SettingCategory.MAINTENANCE,
    settingKey: 'maintenance.message',
    settingValue: 'The system is currently under maintenance. Please try again later.',
    valueType: SettingValueType.STRING,
    description: 'Maintenance mode message shown to users',
    isPublic: true,
  },
  {
    category: SettingCategory.FEATURE,
    settingKey: 'feature.online_enrollment',
    settingValue: true,
    valueType: SettingValueType.BOOLEAN,
    description: 'Enable online student enrollment',
    isPublic: true,
  },
  {
    category: SettingCategory.BACKUP,
    settingKey: 'backup.schedule',
    settingValue: '0 2 * * *',
    valueType: SettingValueType.STRING,
    description: 'Backup cron schedule (daily at 02:00)',
    isPublic: false,
  },
  {
    category: SettingCategory.BACKUP,
    settingKey: 'backup.retention_days',
    settingValue: 30,
    valueType: SettingValueType.NUMBER,
    description: 'Number of days to retain backups',
    isPublic: false,
  },
];

export async function seedSettings(
  manager: EntityManager,
): Promise<void> {
  const repository = manager.getRepository(SystemSetting);

  for (const setting of DEFAULT_SETTINGS) {
    const existing = await repository.findOne({
      where: { settingKey: setting.settingKey },
    });

    if (!existing) {
      const entity = repository.create({
        category: setting.category,
        settingKey: setting.settingKey,
        settingValue: setting.settingValue,
        valueType: setting.valueType,
        description: setting.description,
        isPublic: setting.isPublic,
        isActive: true,
      } as SystemSetting);
      await repository.save(entity);
    }
  }

  console.log('Settings seeded successfully');
}
