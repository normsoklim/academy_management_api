import {
  IsBoolean,
  IsIn,
  IsJSON,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

import { SettingValueType } from '../enums/setting-value-type.enum.js';

export class UpdateSystemSettingDto {
  @IsString()
  @IsOptional()
  @MaxLength(150)
  settingKey?: string;

  @IsJSON()
  @IsOptional()
  settingValue?: unknown;

  @IsString()
  @IsOptional()
  @IsIn(Object.values(SettingValueType))
  valueType?: SettingValueType;

  @IsString()
  @IsOptional()
  description?: string | null;

  @IsBoolean()
  @IsOptional()
  isPublic?: boolean;

  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}
