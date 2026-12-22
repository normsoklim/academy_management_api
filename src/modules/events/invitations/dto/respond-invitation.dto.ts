import { IsString, IsOptional, MaxLength } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class RespondInvitationDto {
  @ApiPropertyOptional({ example: 'secure-invitation-token' })
  @IsOptional()
  @IsString()
  token?: string;

  @ApiPropertyOptional({ example: 'I accept the invitation.' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
