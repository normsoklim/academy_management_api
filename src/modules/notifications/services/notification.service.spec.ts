import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import type { EntityManager, Repository } from 'typeorm';

import { DataSource } from 'typeorm';

import { User } from '../../users/entities/user.entity.js';
import { Notification } from '../entities/notification.entity.js';
import { NotificationDelivery } from '../entities/notification-delivery.entity.js';
import { NotificationDeliveryAttempt } from '../entities/notification-delivery-attempt.entity.js';
import { NotificationTemplate } from '../entities/notification-template.entity.js';
import { NotificationPreference } from '../entities/notification-preference.entity.js';
import { NotificationOutbox } from '../entities/notification-outbox.entity.js';
import { OutboxService } from '../outbox/outbox.service.js';
import { NotificationPreferencesService } from '../preferences/notification-preferences.service.js';
import { NotificationService } from './notification.service.js';
import {
  NotificationCategory,
  NotificationChannel,
  NotificationDeliveryStatus,
  NotificationPriority,
} from '../common/enums/notification.enums.js';

type MockRepository<T> = {
  create: ReturnType<typeof vi.fn>;
  save: ReturnType<typeof vi.fn>;
  findOne: ReturnType<typeof vi.fn>;
  find: ReturnType<typeof vi.fn>;
  count: ReturnType<typeof vi.fn>;
  update: ReturnType<typeof vi.fn>;
  createQueryBuilder: ReturnType<typeof vi.fn>;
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
    count: vi.fn(),
    update: vi.fn(),
    createQueryBuilder: vi.fn(),
  };
}

async function buildModule(overrides: {
  user?: Partial<User> | null;
  preferenceByKey?: Record<string, NotificationPreference>;
} = {}) {
  const userRepo = mockRepository<User>();
  userRepo.findOne.mockResolvedValue(overrides.user ?? null);

  const prefRepo = mockRepository<NotificationPreference>();
  prefRepo.findOne.mockImplementation(({ where }: { where: Record<string, unknown> }) => {
    const key = `${where.userId}|${where.category}|${where.channel}`;
    return Promise.resolve(overrides.preferenceByKey?.[key] ?? null);
  });

  const notificationRepo = mockRepository<Notification>();
  const deliveryRepo = mockRepository<NotificationDelivery>();
  const attemptRepo = mockRepository<NotificationDeliveryAttempt>();
  const templateRepo = mockRepository<NotificationTemplate>();
  const outboxRepo = mockRepository<NotificationOutbox>();
  const outboxService = {
    createOutbox: vi.fn((input: Record<string, unknown>) => input),
  } as unknown as OutboxService;

  const manager = {
    getRepository: vi.fn((token: unknown) => {
      if (token === User) return userRepo;
      if (token === Notification) return notificationRepo;
      if (token === NotificationDelivery) return deliveryRepo;
      if (token === NotificationDeliveryAttempt) return attemptRepo;
      if (token === NotificationTemplate) return templateRepo;
      if (token === NotificationPreference) return prefRepo;
      if (token === NotificationOutbox) return outboxRepo;
      return mockRepository();
    }),
  } as unknown as EntityManager;

  const dataSource = {
    transaction: vi.fn(async (handler: (m: EntityManager) => unknown) =>
      handler(manager),
    ),
  } as unknown as DataSource;

  const module: TestingModule = await Test.createTestingModule({
    providers: [
      NotificationService,
      { provide: DataSource, useValue: dataSource },
      { provide: getRepositoryToken(User), useValue: userRepo },
      { provide: getRepositoryToken(Notification), useValue: notificationRepo },
      {
        provide: getRepositoryToken(NotificationDelivery),
        useValue: deliveryRepo,
      },
      {
        provide: getRepositoryToken(NotificationDeliveryAttempt),
        useValue: attemptRepo,
      },
      { provide: getRepositoryToken(NotificationTemplate), useValue: templateRepo },
      {
        provide: getRepositoryToken(NotificationPreference),
        useValue: prefRepo,
      },
      { provide: getRepositoryToken(NotificationOutbox), useValue: outboxRepo },
      { provide: OutboxService, useValue: outboxService },
      {
        provide: NotificationPreferencesService,
        useValue: {
          isChannelEnabled: vi.fn(async () => true),
          getPreferences: vi.fn(),
          updatePreferences: vi.fn(),
        },
      },
    ],
  }).compile();

  const service = module.get<NotificationService>(NotificationService);

  return {
    service,
    userRepo,
    notificationRepo,
    deliveryRepo,
    attemptRepo,
    templateRepo,
    prefRepo,
    outboxRepo,
    outboxService,
    dataSource,
    manager,
  };
}

describe('NotificationService', () => {
  describe('sendNotification', () => {
    it('creates a notification, delivery and outbox record when user exists and channel is enabled', async () => {
      const { service, userRepo, notificationRepo, deliveryRepo, outboxRepo, outboxService } =
        await buildModule({
          user: { id: 'user-1', email: 'alice@example.com', deletedAt: null },
        });

      const result = await service.sendNotification({
        userId: 'user-1',
        category: NotificationCategory.PAYMENT,
        eventKey: 'PAYMENT_SUCCESS',
        title: 'Payment Successful',
        message: 'Your payment was completed.',
        channels: [NotificationChannel.IN_APP, NotificationChannel.EMAIL],
      });

      expect(result.notification.userId).toBe('user-1');
      expect(result.notification.category).toBe(NotificationCategory.PAYMENT);
      expect(result.notification.eventKey).toBe('PAYMENT_SUCCESS');

      expect(deliveryRepo.create).toHaveBeenCalled();
      const deliveryCall = deliveryRepo.create.mock.calls[0][0];
      expect(deliveryCall.channel).toBe(NotificationChannel.IN_APP);

      expect(outboxRepo.save).toHaveBeenCalled();
      expect(outboxService.createOutbox).toHaveBeenCalled();
    });

    it('skips a channel when the user preference disables it', async () => {
      const { service, deliveryRepo } = await buildModule({
        user: { id: 'user-2', email: 'bob@example.com', deletedAt: null },
        preferenceByKey: {
          'user-2|PAYMENT|EMAIL': {
            id: 'pref-1',
            userId: 'user-2',
            category: NotificationCategory.PAYMENT,
            channel: NotificationChannel.EMAIL,
            isEnabled: false,
          } as NotificationPreference,
        },
      });

      await service.sendNotification({
        userId: 'user-2',
        category: NotificationCategory.PAYMENT,
        eventKey: 'PAYMENT_SUCCESS',
        title: 'Payment Successful',
        message: 'Your payment was completed.',
        channels: [NotificationChannel.EMAIL],
      });

      expect(deliveryRepo.create).not.toHaveBeenCalled();
    });

    it('sends a mandatory category even when the preference disables it', async () => {
      const { service, deliveryRepo } = await buildModule({
        user: { id: 'user-3', email: 'carol@example.com', deletedAt: null },
        preferenceByKey: {
          'user-3|AUTHENTICATION|EMAIL': {
            id: 'pref-2',
            userId: 'user-3',
            category: NotificationCategory.AUTHENTICATION,
            channel: NotificationChannel.EMAIL,
            isEnabled: false,
          } as NotificationPreference,
        },
      });

      await service.sendNotification({
        userId: 'user-3',
        category: NotificationCategory.AUTHENTICATION,
        eventKey: 'OTP_LOGIN',
        title: 'Your OTP code',
        message: '123456',
        channels: [NotificationChannel.EMAIL],
      });

      expect(deliveryRepo.create).toHaveBeenCalled();
    });

    it('throws NotFoundException when the recipient user does not exist', async () => {
      const { service } = await buildModule({ user: null });

      await expect(
        service.sendNotification({
          userId: 'missing-user',
          category: NotificationCategory.PAYMENT,
          eventKey: 'PAYMENT_SUCCESS',
          title: 'Payment Successful',
          message: 'Your payment was completed.',
          channels: [NotificationChannel.IN_APP],
        }),
      ).rejects.toMatchObject({ message: 'Recipient user not found.' });
    });

    it('uses the default enabled preference when no preference row exists', async () => {
      const { service, deliveryRepo } = await buildModule({
        user: { id: 'user-4', email: 'dan@example.com', deletedAt: null },
      });

      await service.sendNotification({
        userId: 'user-4',
        category: NotificationCategory.LMS,
        eventKey: 'NEW_LESSON',
        title: 'New lesson',
        message: 'A new lesson is available.',
        channels: [NotificationChannel.IN_APP, NotificationChannel.EMAIL],
      });

      // Both channels should be delivered (default enabled).
      expect(deliveryRepo.create).toHaveBeenCalledTimes(2);
    });
  });

  describe('read status', () => {
    it('getUnreadCount counts unread in-app deliveries', async () => {
      const { service, deliveryRepo } = await buildModule();
      deliveryRepo.count.mockResolvedValue(3);

      const result = await service.getUnreadCount('u1');

      expect(result.data.unreadCount).toBe(3);
      expect(deliveryRepo.count).toHaveBeenCalledWith({
        where: {
          notification: { userId: 'u1' },
          channel: NotificationChannel.IN_APP,
          readAt: expect.anything(),
        },
      });
    });

    it('markAsRead sets readAt for the user own delivery', async () => {
      const { service, deliveryRepo } = await buildModule();
      const delivery = {
        id: 'd1',
        notification: { id: 'n1', userId: 'u1' },
        channel: NotificationChannel.IN_APP,
        readAt: null,
      };
      deliveryRepo.findOne.mockResolvedValue(delivery as NotificationDelivery);
      deliveryRepo.save.mockResolvedValue({ ...delivery, readAt: new Date() });

      const result = await service.markAsRead('n1', 'u1');

      expect(deliveryRepo.save).toHaveBeenCalled();
      expect(result.message).toBe('Notification marked as read.');
    });

    it('markAllAsRead updates all unread in-app deliveries for a user', async () => {
      const { service, deliveryRepo } = await buildModule();
      deliveryRepo.update.mockResolvedValue({ affected: 2 });

      const result = await service.markAllAsRead('u1');

      expect(deliveryRepo.update).toHaveBeenCalledWith(
        {
          notification: { userId: 'u1' },
          channel: NotificationChannel.IN_APP,
        },
        { readAt: expect.any(Date) },
      );
      expect(result.message).toBe('All notifications marked as read.');
    });
  });
});
