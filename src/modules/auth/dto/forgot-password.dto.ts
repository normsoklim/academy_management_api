import { IsEmail, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class ForgotPasswordDto {
  @ApiProperty({ example: 'test@example.com', maxLength: 255 })
  @IsEmail()
  @MaxLength(255)
  email: string;
}
