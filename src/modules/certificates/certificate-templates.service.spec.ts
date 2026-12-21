import { NotFoundException, ConflictException } from '@nestjs/common';
import type { EntityManager } from 'typeorm';

import { CertificateTemplatesService } from './services/certificate-templates.service.js';
import { CertificateTemplate } from './entities/certificate-template.entity.js';
import { CertificateType } from './enums/certificate-type.enum.js';
import { CreateCertificateTemplateDto } from './dto/create-certificate-template.dto.js';
import { UpdateCertificateTemplateDto } from './dto/update-certificate-template.dto.js';

const TEMPLATE_ID = '11111111-1111-4111-8111-111111111111';
const ACTOR_ID = '22222222-2222-4222-8222-222222222222';

function buildTemplate(overrides: Record<string, unknown> = {}): CertificateTemplate {
  return {
    id: TEMPLATE_ID,
    code: 'COURSE_COMPLETION_DEFAULT',
    name: 'Course Completion Default',
    description: 'Default course completion template',
    certificateType: CertificateType.COURSE_COMPLETION,
    title: 'Certificate of Completion',
    bodyTemplate: null,
    layoutConfig: null,
    version: 1,
    isDefault: true,
    isActive: true,
    createdBy: ACTOR_ID,
    updatedBy: ACTOR_ID,
    deletedAt: null,
    ...overrides,
  } as CertificateTemplate;
}

function setupService(overrides: {
  templateRepository?: Record<string, unknown>;
} = {}) {
  const manager = {
    getRepository: vi.fn((entity: unknown) => {
      const repoMap = new Map([
        [CertificateTemplate, overrides.templateRepository ?? {}],
      ]);
      const repo = repoMap.get(entity);
      if (!repo) {
        throw new Error('Unexpected repository requested.');
      }
      return repo;
    }),
    update: vi.fn(),
    createQueryBuilder: vi.fn(() => ({
      update: vi.fn().mockReturnThis(),
      set: vi.fn().mockReturnThis(),
      where: vi.fn().mockReturnThis(),
      andWhere: vi.fn().mockReturnThis(),
      execute: vi.fn().mockResolvedValue(undefined),
    })),
  } as unknown as EntityManager;

  const dataSource = {
    transaction: vi.fn(async (callback: (m: EntityManager) => unknown) =>
      callback(manager),
    ),
  } as unknown as any;

  const service = new CertificateTemplatesService(
    overrides.templateRepository ?? ({} as never),
    dataSource,
  );

  return {
    service,
    manager,
    dataSource,
  };
}

describe('CertificateTemplatesService', () => {
  describe('create', () => {
    const dto: CreateCertificateTemplateDto = {
      code: 'NEW_TEMPLATE',
      name: 'New Template',
      description: 'A new template',
      certificateType: CertificateType.COURSE,
      title: 'Certificate of Completion',
      bodyTemplate: 'Congratulations {{studentName}}!',
      isDefault: false,
      isActive: true,
    };

    it('should create a template successfully', async () => {
      const { service } = setupService({
        templateRepository: {
          findOne: vi.fn().mockResolvedValue(null),
          create: vi.fn((input: Partial<CertificateTemplate>) => ({ ...input })),
          save: vi.fn(async (template: Partial<CertificateTemplate>) => ({
            ...buildTemplate(),
            ...template,
          })),
        },
      });

      const result = await service.create(dto, ACTOR_ID);

      expect(result.code).toBe(dto.code);
      expect(result.name).toBe(dto.name);
    });

    it('should throw ConflictException when code already exists', async () => {
      const { service } = setupService({
        templateRepository: {
          findOne: vi.fn().mockResolvedValue(buildTemplate()),
        },
      });

      await expect(service.create(dto, ACTOR_ID)).rejects.toThrow(
        ConflictException,
      );
    });
  });

  describe('findAll', () => {
    it('should return all non-deleted templates', async () => {
      const templates = [buildTemplate(), buildTemplate({ id: 'different-id' })];
      const { service } = setupService({
        templateRepository: {
          find: vi.fn().mockResolvedValue(templates),
        },
      });

      const result = await service.findAll();

      expect(result).toHaveLength(2);
    });
  });

  describe('findOne', () => {
    it('should return template when found', async () => {
      const { service } = setupService({
        templateRepository: {
          findOne: vi.fn().mockResolvedValue(buildTemplate()),
        },
      });

      const result = await service.findOne(TEMPLATE_ID);

      expect(result.id).toBe(TEMPLATE_ID);
    });

    it('should throw NotFoundException when not found', async () => {
      const { service } = setupService({
        templateRepository: {
          findOne: vi.fn().mockResolvedValue(null),
        },
      });

      await expect(service.findOne(TEMPLATE_ID)).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('update', () => {
    const updateDto: UpdateCertificateTemplateDto = {
      name: 'Updated Name',
    };

    it('should update a template successfully', async () => {
      const { service } = setupService({
        templateRepository: {
          findOne: vi.fn().mockResolvedValue(buildTemplate()),
          save: vi.fn(async (template: Partial<CertificateTemplate>) => ({
            ...buildTemplate(),
            ...template,
          })),
        },
      });

      const result = await service.update(TEMPLATE_ID, updateDto, ACTOR_ID);

      expect(result.name).toBe('Updated Name');
    });

    it('should throw NotFoundException when template not found', async () => {
      const { service } = setupService({
        templateRepository: {
          findOne: vi.fn().mockResolvedValue(null),
        },
      });

      await expect(
        service.update(TEMPLATE_ID, updateDto, ACTOR_ID),
      ).rejects.toThrow(NotFoundException);
    });
  });

  describe('deactivate', () => {
    it('should deactivate a template', async () => {
      const { service } = setupService({
        templateRepository: {
          findOne: vi.fn().mockResolvedValue(buildTemplate()),
          save: vi.fn(async (template: Partial<CertificateTemplate>) => ({
            ...buildTemplate(),
            isActive: false,
          })),
        },
      });

      const result = await service.deactivate(TEMPLATE_ID, ACTOR_ID);

      expect(result.isActive).toBe(false);
    });
  });
});
