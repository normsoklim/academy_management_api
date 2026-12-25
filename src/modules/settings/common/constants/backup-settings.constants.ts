import { BackupFrequency } from '../enums/backup-frequency.enum.js';

export const BACKUP_SETTING_DEFAULTS = {
  enabled: false,
  frequency: BackupFrequency.DAILY,
  scheduleTime: '02:00',
  timezone: 'Asia/Phnom_Penh',
  retentionDays: 30,
  storageProvider: 'CLOUDFLARE_R2',
  encryptionRequired: true,
  includeDatabase: true,
  includeFiles: false,
} as const;
