import { IsString, Length } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class VerifyEmailDto {
  @ApiProperty({ example: 'test@example.com' })
  @IsString()
  email: string;

  @ApiProperty({ example: '483920', description: 'The 6-digit code sent to your email' })
  @IsString()
  @Length(6, 6)
  code: string;
}
