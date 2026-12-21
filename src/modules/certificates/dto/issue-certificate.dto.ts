import {
  IsString,
  IsUUID,
  IsOptional,
  IsEnum,
  IsDateString,
  IsPositive,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { CertificateType } from '../enums/certificate-type.enum.js';

export class IssueCertificateDto {
  @ApiProperty({ description: 'Student ID', format: 'uuid' })
  @IsUUID()
  studentId: string;

  @ApiProperty({ description: 'Enrollment ID', format: 'uuid' })
  @IsUUID()
  enrollmentId: string;

  @ApiProperty({ description: 'Course ID', format: 'uuid' })
  @IsUUID()
  courseId: string;

  @ApiPropertyOptional({ description: 'Batch ID', format: 'uuid' })
  @IsOptional()
  @IsUUID()
  batchId?: string | null;

  @ApiProperty({ enum: CertificateType, description: 'Certificate type' })
  @IsEnum(CertificateType)
  certificateType: CertificateType;

  @ApiProperty({ description: 'Template ID', format: 'uuid' })
  @IsUUID()
  templateId: string;

  @ApiProperty({ description: 'Completion date (YYYY-MM-DD)' })
  @IsDateString()
  completionDate: string;

  @ApiPropertyOptional({ description: 'Optional expiration date (ISO 8601)' })
  @IsOptional()
  @IsDateString()
  expiresAt?: string | null;

  @ApiPropertyOptional({ description: 'Issuance notes', maxLength: 1000 })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string | null;
}
