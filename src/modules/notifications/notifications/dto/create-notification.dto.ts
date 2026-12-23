import {
  IsArray,
  IsEnum,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ArrayMinSize,
  ArrayUnique,
  IsUrl,
} from 'class-validator';

import {
  NotificationCategory,
  NotificationChannel,
  NotificationPriority,
} from '../../common/enums/notification.enums.js';

export class CreateNotificationDto {
  @IsUUID()
  userId: string;

  @IsEnum(NotificationCategory)
  category: NotificationCategory;

  @IsString()
  @MaxLength(100)
  eventKey: string;

  @IsString()
  @MaxLength(255)
  title: string;

  @IsString()
  message: string;

  @IsOptional()
  @IsObject()
  data?: Record<string, unknown>;

  @IsOptional()
  @IsUrl({
    require_protocol: true,
  })
  @MaxLength(500)
  actionUrl?: string;

  @IsOptional()
  @IsEnum(NotificationPriority)
  priority?: NotificationPriority;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayUnique()
  @IsEnum(NotificationChannel, { each: true })
  channels: NotificationChannel[];

  @IsString()
  @MaxLength(255)
  idempotencyKey: string;
}
