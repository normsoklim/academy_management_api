import {
  Type,
} from 'class-transformer';
import {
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
  NotificationCategory,
  NotificationChannel,
} from '../../common/enums/notification.enums.js';

export class CreateScheduledNotificationDto {
  @IsString()
  userId: string;

  @IsString()
  @MaxLength(100)
  templateKey: string;

  @IsEnum(NotificationCategory)
  category: NotificationCategory;

  @IsString()
  @MaxLength(100)
  eventKey: string;

  @IsEnum(NotificationChannel)
  channel: NotificationChannel;

  @IsOptional()
  @Type(() => Object)
  templateData?: Record<string, unknown>;

  @IsDateString()
  scheduledAt: string;

  @IsString()
  @MaxLength(255)
  idempotencyKey: string;
}
