import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsUUID } from 'class-validator';

/**
 * Trainer assignment payload. The trainer id comes from the client, but the
 * trainer profile must exist and be active; the batch must exist and not be
 * completed or cancelled.
 */
export class AssignBatchTrainerDto {
  @ApiProperty({ description: 'Active trainer profile id' })
  @IsUUID()
  trainerId: string;

  @ApiPropertyOptional({
    default: false,
    description: 'Marks this trainer as the primary trainer of the batch.',
  })
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}