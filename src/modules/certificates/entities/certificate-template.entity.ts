import {
  Column,
  CreateDateColumn,
  DeleteDateColumn,
  Entity,
  Index,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { CertificateType } from '../enums/certificate-type.enum.js';

/**
 * Defines the design and layout of a certificate. Templates are reusable
 * across issuances and capture the academy's branding, heading, body text
 * template, and layout configuration.
 */
@Entity('certificate_templates')
@Index('UQ_certificate_templates_code', ['code'], { unique: true })
@Index('IDX_certificate_templates_type', ['certificateType'])
@Index('IDX_certificate_templates_is_default', ['isDefault'])
@Index('IDX_certificate_templates_is_active', ['isActive'])
export class CertificateTemplate {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'code', type: 'varchar', length: 100 })
  code: string;

  @Column({ name: 'name', type: 'varchar', length: 150 })
  name: string;

  @Column({ type: 'text', nullable: true })
  description: string | null;

  @Column({
    name: 'certificate_type',
    type: 'enum',
    enum: CertificateType,
    enumName: 'certificate_type_enum',
  })
  certificateType: CertificateType;

  @Column({ name: 'title', type: 'varchar', length: 200 })
  title: string;

  @Column({ name: 'body_template', type: 'text', nullable: true })
  bodyTemplate: string | null;

  @Column({ name: 'layout_config', type: 'jsonb', nullable: true })
  layoutConfig: Record<string, unknown> | null;

  @Column({ name: 'version', type: 'integer', default: 1 })
  version: number;

  @Column({ name: 'is_default', type: 'boolean', default: false })
  isDefault: boolean;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive: boolean;

  @Column({ name: 'created_by', type: 'uuid', nullable: true })
  createdBy: string | null;

  @Column({ name: 'updated_by', type: 'uuid', nullable: true })
  updatedBy: string | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt: Date;

  @DeleteDateColumn({
    name: 'deleted_at',
    type: 'timestamptz',
    nullable: true,
  })
  deletedAt: Date | null;
}
