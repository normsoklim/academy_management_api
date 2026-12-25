import {
  IsBoolean,
  IsIn,
  IsJSON,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

import { SettingCategory } from '../enums/setting-category.enum.js';
import { SettingValueType } from '../enums/setting-value-type.enum.js';

export class CreateSystemSettingDto {
  @IsString()
  @IsNotEmpty()
  @IsIn(Object.values(SettingCategory))
  category: SettingCategory;

  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  settingKey: string;

  @IsJSON()
  @IsOptional()
  settingValue: unknown;

  @IsString()
  @IsNotEmpty()
  @IsIn(Object.values(SettingValueType))
  valueType: SettingValueType;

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
