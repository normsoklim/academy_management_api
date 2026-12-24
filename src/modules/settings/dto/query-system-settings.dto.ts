import {
  IsBoolean,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';
import { Transform } from 'class-transformer';

import { SettingCategory } from '../enums/setting-category.enum.js';

export class QuerySystemSettingsDto {
  @IsString()
  @IsOptional()
  category?: SettingCategory;

  @IsString()
  @IsOptional()
  @MaxLength(150)
  search?: string;

  @IsBoolean()
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (value === 'true') return true;
    if (value === 'false') return false;
    return value;
  })
  isPublic?: boolean;

  @IsBoolean()
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => {
    if (value === 'true') return true;
    if (value === 'false') return false;
    return value;
  })
  isActive?: boolean;

  @IsUUID()
  @IsOptional()
  createdBy?: string;

  @IsString()
  @IsOptional()
  @IsIn(['createdAt', 'updatedAt', 'settingKey', 'category'])
  sortBy?: string;

  @IsString()
  @IsOptional()
  @IsIn(['ASC', 'DESC'])
  sortOrder?: 'ASC' | 'DESC';

  @Transform(({ value }: { value: unknown }) =>
    parseInt(String(value ?? 10), 10),
  )
  @Min(1)
  @IsOptional()
  limit?: number;

  @Transform(({ value }: { value: unknown }) =>
    parseInt(String(value ?? 0), 10),
  )
  @Min(0)
  @IsOptional()
  offset?: number;
}
