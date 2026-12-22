import { IsString, IsOptional, MaxLength } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class RejectRegistrationDto {
  @ApiPropertyOptional({ example: 'Missing required documents.' })
  @IsString()
  @MaxLength(1000)
  reason: string;
}
