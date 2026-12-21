import {
  IsString,
  IsUUID,
  IsOptional,
  IsEnum,
  IsBoolean,
  IsNotEmpty,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { CertificateType } from '../enums/certificate-type.enum.js';

export class CreateCertificateTemplateDto {
  @ApiProperty({ description: 'Unique template code', maxLength: 100 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  code: string;

  @ApiProperty({ description: 'Template name', maxLength: 150 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name: string;

  @ApiPropertyOptional({ description: 'Template description' })
  @IsOptional()
  @IsString()
  description?: string | null;

  @ApiProperty({ enum: CertificateType, description: 'Certificate type' })
  @IsEnum(CertificateType)
  certificateType: CertificateType;

  @ApiProperty({ description: 'Certificate heading', maxLength: 200 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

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
