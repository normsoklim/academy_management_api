import {
  IsString,
  IsNotEmpty,
  MaxLength,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class VerifyCertificateDto {
  @ApiProperty({ description: 'Certificate verification code', maxLength: 100 })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  verificationCode: string;
}
