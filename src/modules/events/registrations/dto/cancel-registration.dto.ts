import { IsString, IsOptional, MaxLength } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class CancelRegistrationDto {
  @ApiPropertyOptional({ example: 'Personal reasons.' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  reason?: string;
}
