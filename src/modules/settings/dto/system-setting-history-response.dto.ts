import { Exclude, Expose } from 'class-transformer';

export class SystemSettingHistoryResponseDto {
  @Expose()
  id: string;

  @Expose()
  settingId: string;

  @Expose()
  actionType: string;

  @Expose()
  oldValue: unknown;

  @Expose()
  newValue: unknown;

  @Expose()
  changedBy: string | null;

  @Expose()
  changeReason: string | null;

  @Expose()
  createdAt: Date;

  constructor(partial: Partial<SystemSettingHistoryResponseDto>) {
    Object.assign(this, partial);
  }
}
