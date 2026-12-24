import { Exclude, Expose } from 'class-transformer';

export class SystemSettingResponseDto {
  @Expose()
  id: string;

  @Expose()
  category: string;

  @Expose()
  settingKey: string;

  @Expose()
  settingValue: unknown;

  @Expose()
  valueType: string;

  @Expose()
  description: string | null;

  @Expose()
  isPublic: boolean;

  @Expose()
  isActive: boolean;

  @Expose()
  createdBy: string | null;

  @Expose()
  updatedBy: string | null;

  @Expose()
  createdAt: Date;

  @Expose()
  updatedAt: Date;

  @Exclude()
  deletedAt: Date | null;

  constructor(partial: Partial<SystemSettingResponseDto>) {
    Object.assign(this, partial);
  }
}
