export enum SettingCategory {
  GENERAL = 'GENERAL',
  ACADEMIC = 'ACADEMIC',
  SYSTEM = 'SYSTEM',
  SECURITY = 'SECURITY',
  NOTIFICATION = 'NOTIFICATION',
  EMAIL = 'EMAIL',
  PAYMENT = 'PAYMENT',
  STORAGE = 'STORAGE',
  INTEGRATION = 'INTEGRATION',
  MAINTENANCE = 'MAINTENANCE',
  FEATURE = 'FEATURE',
  BACKUP = 'BACKUP',
}

export const SETTING_CATEGORIES: SettingCategory[] = [
  SettingCategory.GENERAL,
  SettingCategory.ACADEMIC,
  SettingCategory.SYSTEM,
  SettingCategory.SECURITY,
  SettingCategory.NOTIFICATION,
  SettingCategory.EMAIL,
  SettingCategory.PAYMENT,
  SettingCategory.STORAGE,
  SettingCategory.INTEGRATION,
  SettingCategory.MAINTENANCE,
  SettingCategory.FEATURE,
  SettingCategory.BACKUP,
];

export function isValidSettingCategory(value: string): value is SettingCategory {
  return SETTING_CATEGORIES.includes(value as SettingCategory);
}
