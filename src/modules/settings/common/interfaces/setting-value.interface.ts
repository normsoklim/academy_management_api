import { SettingValueType } from '../../enums/setting-value-type.enum.js';

export interface SettingValue {
  value: unknown;
  type: SettingValueType;
}

export interface SettingResponse {
  id: string;
  category: string;
  settingKey: string;
  settingValue: unknown;
  valueType: SettingValueType;
  description: string | null;
  isPublic: boolean;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}
