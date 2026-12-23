import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';

export class MarkAllPresentDto {
  @ApiPropertyOptional({
    description: 'Optional remarks applied to all records marked present.',
    maxLength: 1000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  remarks: string | null;
}
