import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import type { Repository } from 'typeorm';

import { NotificationPreference } from '../entities/notification-preference.entity.js';
import { NotificationPreferencesService } from './notification-preferences.service.js';
import {
  DEFAULT_NOTIFICATION_PREFERENCES,
  isMandatoryNotification,
  MANDATORY_NOTIFICATION_EVENTS,
} from './notification-preferences.policy.js';
import {
  NotificationCategory,
  NotificationChannel,
} from '../common/enums/notification.enums.js';

type MockRepository<T> = {
  create: ReturnType<typeof vi.fn>;
  save: ReturnType<typeof vi.fn>;
  findOne: ReturnType<typeof vi.fn>;
  find: ReturnType<typeof vi.fn>;
};

function mockRepository<T>(): MockRepository<T> {
  return {
    create: vi.fn((value: Partial<T>) => value as T),
    save: vi.fn(async (value: Partial<T>) => ({
      id: 'saved-id',
      ...value,
    }) as T),
    findOne: vi.fn(),
    find: vi.fn(),
  };
}

async function buildModule(overrides: {
  savedPreferences?: NotificationPreference[];
} = {}) {
  const preferenceRepo = mockRepository<NotificationPreference>();
  preferenceRepo.find.mockResolvedValue(overrides.savedPreferences ?? []);
  preferenceRepo.manager = {
    transaction: vi.fn(async (handler: (m: unknown) => unknown) =>
      handler({ getRepository: () => preferenceRepo }),
    ),
  };

  const module: TestingModule = await Test.createTestingModule({
    providers: [
      NotificationPreferencesService,
      {
        provide: getRepositoryToken(NotificationPreference),
        useValue: preferenceRepo,
      },
    ],
  }).compile();

  const service = module.get<NotificationPreferencesService>(
    NotificationPreferencesService,
  );

  return { service, preferenceRepo };
}

describe('NotificationPreferencesService', () => {
  describe('getPreferences', () => {
    it('returns every category/channel combination with defaults when nothing is saved', async () => {
      const { service } = await buildModule();

      const result = await service.getPreferences('user-1');

      const expectedCount =
        Object.values(NotificationCategory).length *
        Object.values(NotificationChannel).length;

      expect(result).toHaveLength(expectedCount);

      const paymentEmail = result.find(
        (item) =>
          item.category === NotificationCategory.PAYMENT &&
          item.channel === NotificationChannel.EMAIL,
      );

      expect(paymentEmail?.isEnabled).toBe(true);

      const lmsEmail = result.find(
        (item) =>
          item.category === NotificationCategory.LMS &&
          item.channel === NotificationChannel.EMAIL,
      );

      expect(lmsEmail?.isEnabled).toBe(
        DEFAULT_NOTIFICATION_PREFERENCES[NotificationCategory.LMS][
          NotificationChannel.EMAIL
        ],
      );
    });

    it('returns saved values when preferences exist', async () => {
      const { service, preferenceRepo } = await buildModule({
        savedPreferences: [
          {
            id: 'p1',
            userId: 'user-1',
            category: NotificationCategory.LMS,
            channel: NotificationChannel.EMAIL,
            isEnabled: false,
          } as NotificationPreference,
        ],
      });

      const result = await service.getPreferences('user-1');

      const lmsEmail = result.find(
        (item) =>
          item.category === NotificationCategory.LMS &&
          item.channel === NotificationChannel.EMAIL,
      );

      expect(lmsEmail?.isEnabled).toBe(false);
      expect(preferenceRepo.find).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
      });
    });
  });

  describe('updatePreferences', () => {
    it('updates existing preferences and creates missing ones in a batch', async () => {
      const { service, preferenceRepo } = await buildModule();
      preferenceRepo.findOne
        .mockResolvedValueOnce(null) // LMS email -> create
        .mockResolvedValueOnce({
          id: 'p2',
          userId: 'user-1',
          category: NotificationCategory.LMS,
          channel: NotificationChannel.IN_APP,
          isEnabled: true,
        } as NotificationPreference); // LMS in-app -> update

      const result = await service.updatePreferences('user-1', {
        preferences: [
          {
            category: NotificationCategory.LMS,
            channel: NotificationChannel.EMAIL,
            isEnabled: false,
          },
          {
            category: NotificationCategory.LMS,
            channel: NotificationChannel.IN_APP,
            isEnabled: false,
          },
        ],
      });

      expect(preferenceRepo.create).toHaveBeenCalledWith({
        userId: 'user-1',
        category: NotificationCategory.LMS,
        channel: NotificationChannel.EMAIL,
        isEnabled: false,
      });

      expect(result).toHaveLength(
        Object.values(NotificationCategory).length *
          Object.values(NotificationChannel).length,
      );
    });

    it('rejects duplicate category/channel pairs in the same request', async () => {
      const { service } = await buildModule();

      await expect(
        service.updatePreferences('user-1', {
          preferences: [
            {
              category: NotificationCategory.LMS,
              channel: NotificationChannel.EMAIL,
              isEnabled: false,
            },
            {
              category: NotificationCategory.LMS,
              channel: NotificationChannel.EMAIL,
              isEnabled: true,
            },
          ],
        }),
      ).rejects.toMatchObject({
        message: 'Duplicate preference: LMS:EMAIL',
      });
    });
  });

  describe('isChannelEnabled', () => {
    it('returns true for mandatory security event keys regardless of preference', async () => {
      const { service, preferenceRepo } = await buildModule();
      preferenceRepo.findOne.mockResolvedValue({
        id: 'p1',
        userId: 'user-1',
        category: NotificationCategory.AUTHENTICATION,
        channel: NotificationChannel.EMAIL,
        isEnabled: false,
      } as NotificationPreference);

      for (const eventKey of MANDATORY_NOTIFICATION_EVENTS) {
        const enabled = await service.isChannelEnabled(
          'user-1',
          NotificationCategory.AUTHENTICATION,
          NotificationChannel.EMAIL,
          eventKey,
        );
        expect(enabled).toBe(true);
      }
    });

    it('falls back to default when no preference is saved', async () => {
      const { service, preferenceRepo } = await buildModule();
      preferenceRepo.findOne.mockResolvedValue(null);

      const enabled = await service.isChannelEnabled(
        'user-1',
        NotificationCategory.PAYMENT,
        NotificationChannel.EMAIL,
        'PAYMENT_SUCCESS',
      );

      expect(enabled).toBe(true);
    });

    it('respects a saved disabled preference for non-mandatory events', async () => {
      const { service, preferenceRepo } = await buildModule();
      preferenceRepo.findOne.mockResolvedValue({
        id: 'p1',
        userId: 'user-1',
        category: NotificationCategory.LMS,
        channel: NotificationChannel.EMAIL,
        isEnabled: false,
      } as NotificationPreference);

      const enabled = await service.isChannelEnabled(
        'user-1',
        NotificationCategory.LMS,
        NotificationChannel.EMAIL,
        'LMS_NEW_LESSON',
      );

      expect(enabled).toBe(false);
    });
  });
});

describe('Notification preference policy', () => {
  it('lists mandatory security event keys', () => {
    expect(MANDATORY_NOTIFICATION_EVENTS).toContain('PASSWORD_RESET');
    expect(MANDATORY_NOTIFICATION_EVENTS).toContain('EMAIL_VERIFICATION');
  });

  it('identifies mandatory notifications', () => {
    expect(isMandatoryNotification('PASSWORD_RESET')).toBe(true);
    expect(isMandatoryNotification('LMS_NEW_LESSON')).toBe(false);
  });

  it('provides defaults for every category and channel', () => {
    for (const category of Object.values(NotificationCategory)) {
      for (const channel of Object.values(NotificationChannel)) {
        expect(
          DEFAULT_NOTIFICATION_PREFERENCES[category][channel],
        ).toBeDefined();
      }
    }
  });
});
