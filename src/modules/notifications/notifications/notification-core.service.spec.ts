import { Test, TestingModule } from '@nestjs/testing';
import type { EntityManager } from 'typeorm';
import { DataSource } from 'typeorm';

import { User } from '../../users/entities/user.entity.js';
import { Notification } from '../entities/notification.entity.js';
import { NotificationDelivery } from '../entities/notification-delivery.entity.js';
import { NotificationOutbox } from '../entities/notification-outbox.entity.js';
import { NotificationCoreService } from './notification-core.service.js';
import {
  NotificationCategory,
  NotificationChannel,
  NotificationDeliveryStatus,
  NotificationPriority,
} from '../common/enums/notification.enums.js';
import { CreateNotificationInput } from './interfaces/create-notification.interface.js';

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

function buildInput(overrides: Partial<CreateNotificationInput> = {}): CreateNotificationInput {
  return {
    userId: 'user-1',
    category: NotificationCategory.PAYMENT,
    eventKey: 'PAYMENT_SUCCESS',
    title: 'Payment Successful',
    message: 'Your payment was completed.',
    channels: [NotificationChannel.IN_APP, NotificationChannel.EMAIL],
    idempotencyKey: 'payment-success:pay-1:user-1',
    ...overrides,
  };
}

function makeManager(
  userRepo: MockRepository<User>,
  notificationRepo: MockRepository<Notification>,
  deliveryRepo: MockRepository<NotificationDelivery>,
  outboxRepo: MockRepository<NotificationOutbox>,
) {
  return {
    getRepository: vi.fn((token: unknown) => {
      if (token === User) return userRepo;
      if (token === Notification) return notificationRepo;
      if (token === NotificationDelivery) return deliveryRepo;
      if (token === NotificationOutbox) return outboxRepo;
      return mockRepository();
    }),
  } as unknown as EntityManager;
}

function makeDataSource(manager: EntityManager, outboxRepo: MockRepository<NotificationOutbox>) {
  return {
    transaction: vi.fn(async (handler: (m: EntityManager) => unknown) =>
      handler(manager),
    ),
    getRepository: vi.fn(() => outboxRepo),
  } as unknown as DataSource;
}

async function buildModule(overrides: {
  user?: Partial<User> | null;
  transactionThrow?: unknown;
} = {}) {
  const userRepo = mockRepository<User>();
  userRepo.findOne.mockResolvedValue(overrides.user ?? null);

  const notificationRepo = mockRepository<Notification>();
  const deliveryRepo = mockRepository<NotificationDelivery>();
  const outboxRepo = mockRepository<NotificationOutbox>();

  const manager = makeManager(
    userRepo,
    notificationRepo,
    deliveryRepo,
    outboxRepo,
  );

  const dataSource = makeDataSource(manager, outboxRepo);

  if (overrides.transactionThrow) {
    dataSource.transaction = vi.fn(async () => {
      throw overrides.transactionThrow;
    });
  }

  const module: TestingModule = await Test.createTestingModule({
    providers: [
      NotificationCoreService,
      { provide: DataSource, useValue: dataSource },
    ],
  }).compile();

  const service = module.get<NotificationCoreService>(NotificationCoreService);

  return {
    service,
    userRepo,
    notificationRepo,
    deliveryRepo,
    outboxRepo,
    dataSource,
    manager,
  };
}

describe('NotificationCoreService', () => {
  describe('create', () => {
    it('creates an email and in-app notification for an existing user', async () => {
      const { service, userRepo, notificationRepo, deliveryRepo, outboxRepo } =
        await buildModule({
          user: { id: 'user-1', email: 'alice@example.com' },
        });

      notificationRepo.save.mockResolvedValue({
        id: 'notif-1',
      } as Notification);
      deliveryRepo.save.mockResolvedValue([
        { id: 'del-1', channel: NotificationChannel.IN_APP },
        { id: 'del-2', channel: NotificationChannel.EMAIL },
      ] as unknown as NotificationDelivery[]);
      outboxRepo.save.mockResolvedValue({ id: 'outbox-1' } as NotificationOutbox);

      const result = await service.create(buildInput());

      expect(userRepo.findOne).toHaveBeenCalledWith({ where: { id: 'user-1' } });
      expect(result.notificationId).toBe('notif-1');
      expect(result.deliveryIds).toEqual(['del-1', 'del-2']);
      expect(result.outboxId).toBe('outbox-1');
      expect(result.alreadyExists).toBe(false);

      expect(notificationRepo.create).toHaveBeenCalledWith({
        userId: 'user-1',
        category: NotificationCategory.PAYMENT,
        eventKey: 'PAYMENT_SUCCESS',
        title: 'Payment Successful',
        message: 'Your payment was completed.',
        data: {},
        actionUrl: null,
        priority: NotificationPriority.NORMAL,
      });

      expect(deliveryRepo.create).toHaveBeenCalledTimes(2);
      const emailDelivery = deliveryRepo.create.mock.calls[1][0];
      expect(emailDelivery.channel).toBe(NotificationChannel.EMAIL);
      expect(emailDelivery.recipient).toBe('alice@example.com');
      expect(emailDelivery.status).toBe(NotificationDeliveryStatus.PENDING);

      expect(outboxRepo.create).toHaveBeenCalledWith({
        eventKey: 'NOTIFICATION_CREATED',
        aggregateType: 'NOTIFICATION',
        aggregateId: 'notif-1',
        idempotencyKey: 'payment-success:pay-1:user-1',
        payload: {
          notificationId: 'notif-1',
          deliveryIds: ['del-1', 'del-2'],
        },
        status: 'PENDING',
        attempts: 0,
      });
    });

    it('creates an in-app-only notification with recipient set to user id', async () => {
      const { service, notificationRepo, deliveryRepo, outboxRepo } =
        await buildModule({
          user: { id: 'user-2', email: 'bob@example.com' },
        });

      notificationRepo.save.mockResolvedValue({ id: 'notif-2' } as Notification);
      deliveryRepo.save.mockResolvedValue([
        { id: 'del-3', channel: NotificationChannel.IN_APP },
      ] as unknown as NotificationDelivery[]);
      outboxRepo.save.mockResolvedValue({ id: 'outbox-2' } as NotificationOutbox);

      const result = await service.create(
        buildInput({ channels: [NotificationChannel.IN_APP] }),
      );

      expect(result.deliveryIds).toEqual(['del-3']);
      const inAppDelivery = deliveryRepo.create.mock.calls[0][0];
      expect(inAppDelivery.channel).toBe(NotificationChannel.IN_APP);
      expect(inAppDelivery.recipient).toBe('user-2');
    });

    it('throws NotFoundException when the recipient user does not exist', async () => {
      const { service } = await buildModule({ user: null });

      await expect(
        service.create(buildInput()),
      ).rejects.toMatchObject({
        message: 'Notification recipient was not found.',
      });
    });

    it('throws BadRequestException when email is requested but the user has no email', async () => {
      const { service } = await buildModule({
        user: { id: 'user-3', email: '' },
      });

      await expect(
        service.create(buildInput({ channels: [NotificationChannel.EMAIL] })),
      ).rejects.toMatchObject({
        message: 'The user does not have an email address.',
      });
    });

    it('throws BadRequestException when no channel is selected', async () => {
      const { service } = await buildModule({
        user: { id: 'user-4', email: 'dan@example.com' },
      });

      await expect(
        service.create(buildInput({ channels: [] })),
      ).rejects.toMatchObject({
        message: 'At least one notification channel is required.',
      });
    });

    it('throws BadRequestException when the idempotency key is blank', async () => {
      const { service } = await buildModule({
        user: { id: 'user-5', email: 'dan@example.com' },
      });

      await expect(
        service.create(buildInput({ idempotencyKey: '' })),
      ).rejects.toMatchObject({
        message: 'An idempotency key is required.',
      });
    });

    it('returns the existing result when the same idempotency key is reused', async () => {
      const { service, outboxRepo, notificationRepo, deliveryRepo } =
        await buildModule({
          user: { id: 'user-6', email: 'erin@example.com' },
        });

      notificationRepo.save.mockResolvedValue({ id: 'notif-6' } as Notification);
      deliveryRepo.save.mockResolvedValue([
        { id: 'del-6', channel: NotificationChannel.IN_APP },
      ] as unknown as NotificationDelivery[]);
      outboxRepo.save.mockResolvedValue({ id: 'outbox-6' } as NotificationOutbox);

      await service.create(buildInput());

      outboxRepo.findOne.mockResolvedValue({
        id: 'outbox-6',
        idempotencyKey: 'payment-success:pay-1:user-1',
        payload: {
          notificationId: 'notif-6',
          deliveryIds: ['del-6'],
        },
      } as unknown as NotificationOutbox);
      notificationRepo.findOne.mockResolvedValue({ id: 'notif-6' } as Notification);
      deliveryRepo.find.mockResolvedValue([
        { id: 'del-6' },
      ] as unknown as NotificationDelivery[]);

      const result = await service.create(buildInput());

      expect(result.alreadyExists).toBe(true);
      expect(result.notificationId).toBe('notif-6');
      expect(result.deliveryIds).toEqual(['del-6']);
      expect(result.outboxId).toBe('outbox-6');
    });

    it('returns existing result on concurrent unique idempotency violation', async () => {
      const uniqueViolation = new Error('duplicate key') as unknown as {
        code: '23505';
        constraint: 'UQ_notification_outbox_idempotency';
        driverError: { code: '23505'; constraint: 'UQ_notification_outbox_idempotency' };
      };
      uniqueViolation.code = '23505';
      uniqueViolation.constraint = 'UQ_notification_outbox_idempotency';

      const userRepo = mockRepository<User>();
      userRepo.findOne.mockResolvedValue({
        id: 'user-7',
        email: 'frank@example.com',
      });

      const notificationRepo = mockRepository<Notification>();
      const deliveryRepo = mockRepository<NotificationDelivery>();
      const outboxRepo = mockRepository<NotificationOutbox>();
      outboxRepo.findOne.mockResolvedValue({
        id: 'outbox-7',
        idempotencyKey: 'payment-success:pay-1:user-1',
        payload: {
          notificationId: 'notif-7',
          deliveryIds: ['del-7'],
        },
      } as unknown as NotificationOutbox);

      const manager = makeManager(
        userRepo,
        notificationRepo,
        deliveryRepo,
        outboxRepo,
      );

      const dataSource = makeDataSource(manager, outboxRepo);
      dataSource.transaction = vi.fn(async () => {
        throw uniqueViolation;
      });

      const module = await Test.createTestingModule({
        providers: [
          NotificationCoreService,
          { provide: DataSource, useValue: dataSource },
        ],
      }).compile();

      const throwingService = module.get<NotificationCoreService>(NotificationCoreService);

      const result = await throwingService.create(buildInput());

      expect(result.alreadyExists).toBe(true);
      expect(result.notificationId).toBe('notif-7');
    });
  });
});
