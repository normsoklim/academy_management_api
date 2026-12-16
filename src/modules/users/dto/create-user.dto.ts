import {
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  Length,
  Matches,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { UserStatus } from '../entities/user.entity.js';

export class CreateUserDto {
  @ApiProperty({ example: 'Sok', minLength: 2, maxLength: 150 })
  @IsString()
  @Length(2, 150)
  firstName: string;

  @ApiProperty({ example: 'Lim', minLength: 2, maxLength: 150 })
  @IsString()
  @Length(2, 150)
  lastName: string;

  @ApiProperty({ example: 'soklim@example.com', maxLength: 255 })
  @IsEmail()
  @MaxLength(255)
  email: string;

  @ApiPropertyOptional({ example: '+85512345678', maxLength: 30 })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  @Matches(/^[0-9+\-\s()]*$/)
  phone?: string;

  @ApiPropertyOptional({ enum: UserStatus, default: UserStatus.ACTIVE })
  @IsOptional()
  @IsEnum(UserStatus)
  status?: UserStatus;
}
