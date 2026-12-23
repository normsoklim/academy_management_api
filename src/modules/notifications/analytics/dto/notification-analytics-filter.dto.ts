import {
  Transform,
  Type,
} from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import {
  NotificationChannel,
  NotificationCategory,
} from '../../common/enums/notification.enums.js';

export class NotificationAnalyticsFilterDto {
  @IsOptional()
  @Transform(({ value }) => {
    if (value === 'true') return true;
    if (value === 'false') return false;
    return value;
  })
  @IsBoolean()
  excludeDeleted?: boolean;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  endDate?: string;

  @IsOptional()
  @IsEnum(NotificationChannel)
  channel?: NotificationChannel;

  @IsOptional()
  @IsEnum(NotificationCategory)
  category?: NotificationCategory;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  eventKey?: string;
}

export class NotificationTrendFilterDto extends NotificationAnalyticsFilterDto {
  @IsOptional()
  @Transform(({ value }) => {
    if (value === 'DAY') return 'day';
    if (value === 'WEEK') return 'week';
    if (value === 'MONTH') return 'month';
    return value;
  })
  @IsEnum(['day', 'week', 'month'])
  groupBy: 'day' | 'week' | 'month' = 'day';
}
