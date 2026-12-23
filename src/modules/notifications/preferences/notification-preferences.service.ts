import {
  BadRequestException,
  Injectable,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { NotificationPreference } from '../entities/notification-preference.entity.js';
import {
  NotificationCategory,
  NotificationChannel,
} from '../common/enums/notification.enums.js';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  isMandatoryNotification,
} from './notification-preferences.policy.js';
import { UpdateNotificationPreferencesDto } from './dto/update-notification-preferences.dto.js';

@Injectable()
export class NotificationPreferencesService {
  constructor(
    @InjectRepository(NotificationPreference)
    private readonly preferenceRepository: Repository<NotificationPreference>,
  ) {}

  async getPreferences(userId: string) {
    const savedPreferences = await this.preferenceRepository.find({
      where: { userId },
    });

    const result = Object.values(NotificationCategory).flatMap((category) =>
      Object.values(NotificationChannel).map((channel) => {
        const saved = savedPreferences.find(
          (item) =>
            item.category === category && item.channel === channel,
        );

        return {
          category,
          channel,
          isEnabled:
            saved?.isEnabled ??
            DEFAULT_NOTIFICATION_PREFERENCES[category][channel],
        };
      }),
    );

    return result;
  }

  async updatePreferences(
    userId: string,
    dto: UpdateNotificationPreferencesDto,
  ) {
    const seen = new Set<string>();

    for (const item of dto.preferences) {
      const key = `${item.category}:${item.channel}`;

      if (seen.has(key)) {
        throw new BadRequestException(`Duplicate preference: ${key}`);
      }

      seen.add(key);
    }

    await this.preferenceRepository.manager.transaction(async (manager) => {
      const repository = manager.getRepository(NotificationPreference);

      for (const item of dto.preferences) {
        const existing = await repository.findOne({
          where: {
            userId,
            category: item.category,
            channel: item.channel,
          },
        });

        if (existing) {
          existing.isEnabled = item.isEnabled;
          await repository.save(existing);
        } else {
          await repository.save(
            repository.create({
              userId,
              category: item.category,
              channel: item.channel,
              isEnabled: item.isEnabled,
            }),
          );
        }
      }
    });

    return this.getPreferences(userId);
  }

  async isChannelEnabled(
    userId: string,
    category: NotificationCategory,
    channel: NotificationChannel,
    eventKey: string,
  ): Promise<boolean> {
    if (isMandatoryNotification(eventKey)) {
      return true;
    }

    const preference = await this.preferenceRepository.findOne({
      where: { userId, category, channel },
    });

    return (
      preference?.isEnabled ??
      DEFAULT_NOTIFICATION_PREFERENCES[category][channel]
    );
  }
}
