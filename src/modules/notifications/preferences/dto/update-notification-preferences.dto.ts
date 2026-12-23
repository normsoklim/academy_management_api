import {
  IsArray,
  IsBoolean,
  IsEnum,
  ValidateNested,
  ArrayMinSize,
} from 'class-validator';
import { Type } from 'class-transformer';

import {
  NotificationCategory,
  NotificationChannel,
} from '../../common/enums/notification.enums.js';

export class NotificationPreferenceItemDto {
  @IsEnum(NotificationCategory)
  category: NotificationCategory;

  @IsEnum(NotificationChannel)
  channel: NotificationChannel;

  @IsBoolean()
  isEnabled: boolean;
}

export class UpdateNotificationPreferencesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => NotificationPreferenceItemDto)
  preferences: NotificationPreferenceItemDto[];
}
