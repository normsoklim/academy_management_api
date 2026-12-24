import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';

import { ExcuseStatus } from '../enums/excuse-status.enum.js';

export class QueryAttendanceExcusesDto {
  @ApiPropertyOptional({
    enum: ExcuseStatus,
    description: 'Filter excuses by status (PENDING, APPROVED, REJECTED, CANCELLED)',
  })
  @IsOptional()
  @IsEnum(ExcuseStatus)
  status?: ExcuseStatus;
}
