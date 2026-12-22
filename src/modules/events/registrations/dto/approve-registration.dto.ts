import { IsString, IsOptional, MaxLength } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class ApproveRegistrationDto {
  @ApiPropertyOptional({ example: 'Registration approved.' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
