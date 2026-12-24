import {
  IsArray,
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

import { SettingCategory } from '../enums/setting-category.enum.js';

export class CategorySettingItem {
  @IsString()
  @IsNotEmpty()
  settingKey: string;

  @IsObject()
  @IsNotEmpty()
  settingValue: Record<string, unknown>;

  @IsString()
  @IsOptional()
  @IsIn(['STRING', 'NUMBER', 'BOOLEAN', 'OBJECT', 'ARRAY'])
  valueType?: string;

  @IsString()
  @IsOptional()
  description?: string | null;
}

export class UpdateCategorySettingsDto {
  @IsString()
  @IsNotEmpty()
  @IsIn(Object.values(SettingCategory))
  category: SettingCategory;

  @IsArray()
  @IsNotEmpty()
  @ValidateNested({ each: true })
  @Type(() => CategorySettingItem)
  settings: CategorySettingItem[];

  @IsString()
  @IsOptional()
  changeReason?: string | null;
}
