import {
  IsString,
  IsOptional,
  IsUUID,
  IsEnum,
  IsPositive,
  Min,
  Max,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { ApiPropertyOptional } from '@nestjs/swagger';

import { CertificateStatus } from '../enums/certificate-status.enum.js';
import { CertificateType } from '../enums/certificate-type.enum.js';

export class QueryCertificateDto {
  @ApiPropertyOptional({ description: 'Filter by student ID', format: 'uuid' })
  @IsOptional()
  @IsUUID()
  studentId?: string;

  @ApiPropertyOptional({ description: 'Filter by course ID', format: 'uuid' })
  @IsOptional()
  @IsUUID()
  courseId?: string;

  @ApiPropertyOptional({ description: 'Filter by batch ID', format: 'uuid' })
  @IsOptional()
  @IsUUID()
  batchId?: string;

  @ApiPropertyOptional({ description: 'Filter by enrollment ID', format: 'uuid' })
  @IsOptional()
  @IsUUID()
  enrollmentId?: string;

  @ApiPropertyOptional({ enum: CertificateType, description: 'Filter by certificate type' })
  @IsOptional()
  @IsEnum(CertificateType)
  certificateType?: CertificateType;

  @ApiPropertyOptional({ enum: CertificateStatus, description: 'Filter by certificate status' })
  @IsOptional()
  @IsEnum(CertificateStatus)
  status?: CertificateStatus;

  @ApiPropertyOptional({ description: 'Search by certificate number or student name' })
  @IsOptional()
  @IsString()
  search?: string;

  @Transform(({ value }) => (value ? parseInt(value as string, 10) : 10))
  @IsOptional()
  @IsPositive()
  @Min(1)
  @Max(100)
  @ApiPropertyOptional({ description: 'Page size', default: 10 })
  limit?: number;

  @Transform(({ value }) => (value ? parseInt(value as string, 10) : 1))
  @IsOptional()
  @IsPositive()
  @Min(1)
  @ApiPropertyOptional({ description: 'Page number', default: 1 })
  page?: number;
}
