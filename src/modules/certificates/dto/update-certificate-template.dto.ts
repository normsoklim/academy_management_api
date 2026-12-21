import {
  IsString,
  IsOptional,
  IsUUID,
  IsEnum,
  IsBoolean,
  MaxLength,
} from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

import { CertificateType } from '../enums/certificate-type.enum.js';

export class UpdateCertificateTemplateDto {
  @ApiPropertyOptional({ description: 'Template code', maxLength: 100 })
  @IsOptional()
  @IsString()
  @MaxLength(100)
  code?: string;

  @ApiPropertyOptional({ description: 'Template name', maxLength: 150 })
  @IsOptional()
  @IsString()
  @MaxLength(150)
  name?: string;

  @ApiPropertyOptional({ description: 'Template description' })
  @IsOptional()
  @IsString()
  description?: string | null;

  @ApiPropertyOptional({ enum: CertificateType, description: 'Certificate type' })
  @IsOptional()
  @IsEnum(CertificateType)
  certificateType?: CertificateType;

  @ApiPropertyOptional({ description: 'Certificate heading', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  title?: string;

  @ApiPropertyOptional({ description: 'Certificate body text template' })
  @IsOptional()
  @IsString()
  bodyTemplate?: string | null;

  @ApiPropertyOptional({ description: 'Layout and design configuration' })
  @IsOptional()
  layoutConfig?: Record<string, unknown> | null;

  @ApiPropertyOptional({ description: 'Whether this is the default template' })
  @IsOptional()
  @IsBoolean()
  isDefault?: boolean;

  @ApiPropertyOptional({ description: 'Whether the template is active' })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
