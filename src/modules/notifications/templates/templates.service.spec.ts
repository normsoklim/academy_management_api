import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import type { EntityManager } from 'typeorm';

import { DataSource } from 'typeorm';

import { NotificationTemplate } from '../entities/notification-template.entity.js';
import { AuditLogsService } from '../../audit-logs/audit-logs.service.js';
import { TemplatesService } from './templates.service.js';
import { NotificationChannel } from '../common/enums/notification.enums.js';
import { NotificationTemplateRendererService } from './notification-template-renderer.service.js';

type MockRepository<T> = {
  create: ReturnType<typeof vi.fn>;
  save: ReturnType<typeof vi.fn>;
  findOne: ReturnType<typeof vi.fn>;
  find: ReturnType<typeof vi.fn>;
};

function mockRepository<T>(): MockRepository<T> {
  return {
    create: vi.fn((value: Partial<T>) => value as T),
    save: vi.fn(async (value: Partial<T>) => ({ id: 'saved-id', ...value }) as T),
    findOne: vi.fn(),
    find: vi.fn(),
  };
}

async function buildModule() {
  const templateRepo = mockRepository<NotificationTemplate>();

  const manager = {
    getRepository: vi.fn(() => templateRepo),
  } as unknown as EntityManager;

  const dataSource = {
    transaction: vi.fn(async (handler: (m: EntityManager) => unknown) =>
      handler(manager),
    ),
  } as unknown as DataSource;

  const auditLogsService = {
    record: vi.fn(),
  } as unknown as AuditLogsService;

  const module: TestingModule = await Test.createTestingModule({
    providers: [
      TemplatesService,
      { provide: DataSource, useValue: dataSource },
      {
        provide: getRepositoryToken(NotificationTemplate),
        useValue: templateRepo,
      },
      { provide: AuditLogsService, useValue: auditLogsService },
      {
        provide: NotificationTemplateRendererService,
        useValue: {
          render: vi.fn(() => ({
            subject: 'Sample subject',
            title: 'Sample title',
            message: 'Sample message',
            html: '<p>Sample message</p>',
          })),
        },
      },
    ],
  }).compile();

  const service = module.get<TemplatesService>(TemplatesService);

  return { service, templateRepo, auditLogsService };
}

describe('TemplatesService', () => {
  describe('createTemplate', () => {
    it('rejects duplicate template keys', async () => {
      const { service, templateRepo } = await buildModule();
      templateRepo.findOne.mockResolvedValue({
        id: 'existing',
        templateKey: 'PAYMENT_SUCCESS_EMAIL',
      } as NotificationTemplate);

      await expect(
        service.createTemplate(
          {
            templateKey: 'PAYMENT_SUCCESS_EMAIL',
            name: 'Payment Success',
            channel: NotificationChannel.EMAIL,
            bodyTemplate: 'Hello {{name}}',
            createdBy: 'admin-1',
          },
          {},
        ),
      ).rejects.toMatchObject({ message: 'Template key already exists.' });
    });

    it('creates a template and records an audit event', async () => {
      const { service, templateRepo, auditLogsService } = await buildModule();
      templateRepo.findOne.mockResolvedValue(null);

      const result = await service.createTemplate(
        {
          templateKey: 'PAYMENT_SUCCESS_EMAIL',
          name: 'Payment Success',
          channel: NotificationChannel.EMAIL,
          bodyTemplate: 'Hello {{name}}',
          createdBy: 'admin-1',
        },
        {},
      );

      expect(result.data.templateKey).toBe('PAYMENT_SUCCESS_EMAIL');
      expect(templateRepo.save).toHaveBeenCalled();
      expect(auditLogsService.record).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'TEMPLATE_CREATED',
          entityType: 'NOTIFICATION_TEMPLATE',
        }),
        expect.anything(),
      );
    });
  });

  describe('updateTemplate', () => {
    it('rejects unknown template ids', async () => {
      const { service } = await buildModule();

      await expect(
        service.updateTemplate(
          'unknown-id',
          { name: 'Renamed', updatedBy: 'admin-1' },
          {},
        ),
      ).rejects.toMatchObject({ message: 'Notification template not found.' });
    });
  });
});
