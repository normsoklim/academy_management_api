export enum SettingValueType {
  STRING = 'STRING',
  NUMBER = 'NUMBER',
  BOOLEAN = 'BOOLEAN',
  OBJECT = 'OBJECT',
  ARRAY = 'ARRAY',
}

export const SETTING_VALUE_TYPES: SettingValueType[] = [
  SettingValueType.STRING,
  SettingValueType.NUMBER,
  SettingValueType.BOOLEAN,
  SettingValueType.OBJECT,
  SettingValueType.ARRAY,
];

export function isValidSettingValueType(
  value: string,
): value is SettingValueType {
  return SETTING_VALUE_TYPES.includes(value as SettingValueType);
}

export function jsonbTypeofForValueType(
  valueType: SettingValueType,
): 'string' | 'number' | 'boolean' | 'object' | 'array' {
  switch (valueType) {
    case SettingValueType.STRING:
      return 'string';
    case SettingValueType.NUMBER:
      return 'number';
    case SettingValueType.BOOLEAN:
      return 'boolean';
    case SettingValueType.OBJECT:
      return 'object';
    case SettingValueType.ARRAY:
      return 'array';
  }
}
