import {
  Injectable,
  NotFoundException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';

import { NotificationTemplate } from '../entities/notification-template.entity.js';
import {
  NotificationChannel,
} from '../common/enums/notification.enums.js';
import { AuditLogsService } from '../../audit-logs/audit-logs.service.js';
import type { AuditRequestInfo } from '../../../common/request-info.js';
import { NotificationTemplateRendererService } from './notification-template-renderer.service.js';
import {
  NOTIFICATION_TEMPLATE_VARIABLES,
} from './constants/notification-template-variables.js';

function sampleDataFor(templateKey: string): Record<string, unknown> {
  const allowed =
    NOTIFICATION_TEMPLATE_VARIABLES[templateKey] ?? [];

  return Object.fromEntries(
    allowed.map((key) => [key, `Sample ${key}`]),
  );
}

export interface CreateTemplateInput {
  templateKey: string;
  name: string;
  description?: string | null;
  channel: NotificationChannel;
  subject?: string | null;
  titleTemplate?: string | null;
  bodyTemplate: string;
  htmlTemplate?: string | null;
  variables?: Record<string, unknown> | null;
  isActive?: boolean;
  createdBy: string;
}

export interface UpdateTemplateInput {
  name?: string;
  description?: string | null;
  channel?: NotificationChannel;
  subject?: string | null;
  titleTemplate?: string | null;
  bodyTemplate?: string;
  htmlTemplate?: string | null;
  variables?: Record<string, unknown> | null;
  isActive?: boolean;
  updatedBy: string;
}

export interface TemplateFilters {
  page?: number;
  limit?: number;
  channel?: NotificationChannel;
  isActive?: boolean;
  search?: string;
}

@Injectable()
export class TemplatesService {
  constructor(
    private readonly dataSource: DataSource,

    @InjectRepository(NotificationTemplate)
    private readonly templateRepository: Repository<NotificationTemplate>,

    private readonly renderer: NotificationTemplateRendererService,

    private readonly auditLogsService: AuditLogsService,
  ) {}

  async createTemplate(
    input: CreateTemplateInput,
    requestInfo: AuditRequestInfo = {},
  ) {
    const existing = await this.templateRepository.findOne({
      where: { templateKey: input.templateKey },
    });

    if (existing) {
      throw new BadRequestException('Template key already exists.');
    }

    // Validate that the template renders with sample data before persisting.
    this.renderer.render(
      input.templateKey,
      {
        subject: input.subject,
        titleTemplate: input.titleTemplate,
        bodyTemplate: input.bodyTemplate,
        htmlTemplate: input.htmlTemplate,
      },
      sampleDataFor(input.templateKey),
    );

    const template = this.templateRepository.create({
      templateKey: input.templateKey,
      name: input.name,
      description: input.description ?? null,
      channel: input.channel,
      subject: input.subject ?? null,
      titleTemplate: input.titleTemplate ?? null,
      bodyTemplate: input.bodyTemplate,
      htmlTemplate: input.htmlTemplate ?? null,
      variables: input.variables ?? null,
      version: 1,
      isActive: input.isActive ?? false,
      createdBy: input.createdBy,
      updatedBy: input.createdBy,
    });

    const saved = await this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(NotificationTemplate);
      const savedTemplate = await repository.save(template);

      await this.auditLogsService.record(
        {
          actorUserId: input.createdBy,
          action: 'TEMPLATE_CREATED',
          entityType: 'NOTIFICATION_TEMPLATE',
          entityId: savedTemplate.id,
          description: 'Notification template created.',
          newValues: {
            templateKey: savedTemplate.templateKey,
            name: savedTemplate.name,
            channel: savedTemplate.channel,
            version: savedTemplate.version,
          },
          ...requestInfo,
        },
        manager,
      );

      return savedTemplate;
    });

    return {
      message: 'Notification template created successfully.',
      data: saved,
    };
  }

  async findAll(filters: TemplateFilters = {}) {
    const {
      page = 1,
      limit = 20,
      channel,
      isActive,
      search,
    } = filters;

    const query = this.templateRepository
      .createQueryBuilder('template')
      .where('template.deletedAt IS NULL');

    if (channel) {
      query.andWhere('template.channel = :channel', { channel });
    }

    if (isActive !== undefined) {
      query.andWhere('template.isActive = :isActive', { isActive });
    }

    if (search) {
      query.andWhere(
        '(template.templateKey ILIKE :search OR template.name ILIKE :search)',
        { search: `%${search}%` },
      );
    }

    const [data, total] = await query
      .orderBy('template.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      data,
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async findById(id: string) {
    const template = await this.templateRepository.findOne({
      where: { id },
    });

    if (!template) {
      throw new NotFoundException('Notification template not found.');
    }

    return { data: template };
  }

  async updateTemplate(
    id: string,
    input: UpdateTemplateInput,
    requestInfo: AuditRequestInfo = {},
  ) {
    return this.dataSource.transaction(async (manager) => {
      const repository = manager.getRepository(NotificationTemplate);

      const template = await repository.findOne({ where: { id } });

      if (!template) {
        throw new NotFoundException('Notification template not found.');
      }

      const oldValues = {
        templateKey: template.templateKey,
        name: template.name,
        channel: template.channel,
        subject: template.subject,
        titleTemplate: template.titleTemplate,
        bodyTemplate: template.bodyTemplate,
        htmlTemplate: template.htmlTemplate,
        isActive: template.isActive,
      };

      if (input.name !== undefined) {
        template.name = input.name;
      }
      if (input.description !== undefined) {
        template.description = input.description;
      }
      if (input.channel !== undefined) {
        template.channel = input.channel;
      }
      if (input.subject !== undefined) {
        template.subject = input.subject;
      }
      if (input.titleTemplate !== undefined) {
        template.titleTemplate = input.titleTemplate;
      }
      if (input.bodyTemplate !== undefined) {
        template.bodyTemplate = input.bodyTemplate;
      }
      if (input.htmlTemplate !== undefined) {
        template.htmlTemplate = input.htmlTemplate;
      }
      if (input.variables !== undefined) {
        template.variables = input.variables;
      }
      if (input.isActive !== undefined) {
        template.isActive = input.isActive;
      }
      template.updatedBy = input.updatedBy;
      template.version += 1;

      // Validate that the updated template still renders.
      this.renderer.render(
        template.templateKey,
        {
          subject: template.subject,
          titleTemplate: template.titleTemplate,
          bodyTemplate: template.bodyTemplate,
          htmlTemplate: template.htmlTemplate,
        },
        sampleDataFor(template.templateKey),
      );

      const saved = await repository.save(template);

      await this.auditLogsService.record(
        {
          actorUserId: input.updatedBy,
          action: 'TEMPLATE_UPDATED',
          entityType: 'NOTIFICATION_TEMPLATE',
          entityId: id,
          description: 'Notification template updated.',
          oldValues,
          newValues: {
            name: saved.name,
            channel: saved.channel,
            isActive: saved.isActive,
          },
          ...requestInfo,
        },
        manager,
      );

      return {
        message: 'Notification template updated successfully.',
        data: saved,
      };
    });
  }

  async setActive(
    id: string,
    isActive: boolean,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    return this.updateTemplate(
      id,
      { isActive, updatedBy: actorUserId },
      requestInfo,
    );
  }

  async activate(
    id: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    return this.setActive(id, true, actorUserId, requestInfo);
  }

  async deactivate(
    id: string,
    actorUserId: string,
    requestInfo: AuditRequestInfo = {},
  ) {
    return this.setActive(id, false, actorUserId, requestInfo);
  }

  async preview(
    id: string,
    data: Record<string, unknown>,
  ) {
    const template = await this.findByIdInternal(id);

    return this.renderer.render(
      template.templateKey,
      {
        subject: template.subject,
        titleTemplate: template.titleTemplate,
        bodyTemplate: template.bodyTemplate,
        htmlTemplate: template.htmlTemplate,
      },
      data,
    );
  }

  private async findByIdInternal(id: string): Promise<NotificationTemplate> {
    const template = await this.templateRepository.findOne({
      where: { id },
    });

    if (!template) {
      throw new NotFoundException('Notification template not found.');
    }

    return template;
  }
}
