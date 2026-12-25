export enum SettingActionType {
  CREATE = 'CREATE',
  UPDATE = 'UPDATE',
  DEACTIVATE = 'DEACTIVATE',
  ACTIVATE = 'ACTIVATE',
}

export const SETTING_ACTION_TYPES: SettingActionType[] = [
  SettingActionType.CREATE,
  SettingActionType.UPDATE,
  SettingActionType.DEACTIVATE,
  SettingActionType.ACTIVATE,
];

export function isValidSettingActionType(
  value: string,
): value is SettingActionType {
  return SETTING_ACTION_TYPES.includes(value as SettingActionType);
}
