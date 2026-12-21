import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource, IsNull } from 'typeorm';

import { CertificateTemplate } from '../entities/certificate-template.entity.js';
import { CertificateType } from '../enums/certificate-type.enum.js';
import { CreateCertificateTemplateDto } from '../dto/create-certificate-template.dto.js';
import { UpdateCertificateTemplateDto } from '../dto/update-certificate-template.dto.js';

@Injectable()
export class CertificateTemplatesService {
  constructor(
    @InjectRepository(CertificateTemplate)
    private readonly templateRepository: Repository<CertificateTemplate>,
    private readonly dataSource: DataSource,
  ) {}

  async create(dto: CreateCertificateTemplateDto, createdBy: string): Promise<CertificateTemplate> {
    const existing = await this.templateRepository.findOne({
      where: { code: dto.code },
    });

    if (existing) {
      throw new ConflictException(`Certificate template with code "${dto.code}" already exists.`);
    }

    if (dto.isDefault) {
      await this.dataSource.transaction(async (manager) => {
        await manager.update(CertificateTemplate, { isDefault: true }, { isDefault: false });
      });
    }

    const template = this.templateRepository.create({
      ...dto,
      createdBy,
      updatedBy: createdBy,
    });

    return this.templateRepository.save(template);
  }

  async findAll(): Promise<CertificateTemplate[]> {
    return this.templateRepository.find({
      where: { deletedAt: IsNull() },
      order: { createdAt: 'DESC' },
    });
  }

  async findOne(id: string): Promise<CertificateTemplate> {
    const template = await this.templateRepository.findOne({
      where: { id, deletedAt: IsNull() },
    });

    if (!template) {
      throw new NotFoundException('Certificate template not found.');
    }

    return template;
  }

  async findOneByCode(code: string): Promise<CertificateTemplate | null> {
    return this.templateRepository.findOne({
      where: { code, deletedAt: IsNull() },
    });
  }

  async findDefault(templateType?: CertificateType): Promise<CertificateTemplate | null> {
    const where: Record<string, unknown> = { isDefault: true, isActive: true, deletedAt: IsNull() };

    if (templateType) {
      where.certificateType = templateType;
    }

    return this.templateRepository.findOne({ where });
  }

  async update(id: string, dto: UpdateCertificateTemplateDto, updatedBy: string): Promise<CertificateTemplate> {
    const template = await this.findOne(id);

    if (dto.code && dto.code !== template.code) {
      const existing = await this.templateRepository.findOne({
        where: { code: dto.code },
      });

      if (existing) {
        throw new ConflictException(`Certificate template with code "${dto.code}" already exists.`);
      }
    }

    if (dto.isDefault === true) {
      await this.dataSource.transaction(async (manager) => {
        await manager
          .createQueryBuilder()
          .update(CertificateTemplate)
          .set({ isDefault: false })
          .where('isDefault = :isDefault', { isDefault: true })
          .andWhere('id <> :id', { id })
          .execute();
      });
    }

    Object.assign(template, dto, { updatedBy });

    return this.templateRepository.save(template);
  }

  async deactivate(id: string, updatedBy: string): Promise<CertificateTemplate> {
    const template = await this.findOne(id);

    template.isActive = false;
    template.updatedBy = updatedBy;

    return this.templateRepository.save(template);
  }

  async remove(id: string): Promise<void> {
    const template = await this.findOne(id);

    template.deletedAt = new Date();
    await this.templateRepository.save(template);
  }
}
