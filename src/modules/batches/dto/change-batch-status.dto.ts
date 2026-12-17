import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional, IsString, MaxLength } from 'class-validator';

import { BatchStatus } from '../enums/batch-status.enum.js';

/**
 * Status transition payload. The service enforces the allowed transition graph
 * and writes a `batch_status_history` row plus an audit entry in one transaction.
 */
export class ChangeBatchStatusDto {
  @ApiProperty({ enum: BatchStatus })
  @IsEnum(BatchStatus)
  status: BatchStatus;

  @ApiPropertyOptional({
    maxLength: 500,
    example: 'Class registration is ready.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}