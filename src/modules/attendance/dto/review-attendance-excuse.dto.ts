import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class ReviewAttendanceExcuseDto {
  @ApiPropertyOptional({
    description: 'Required when rejecting an excuse.',
    maxLength: 1000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reviewNote?: string | null;
}
