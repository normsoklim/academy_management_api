import {
  IsDateString,
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { StudentGender } from '../enums/student-gender.enum.js';

/**
 * Guest student information submitted during public enrollment.
 *
 * The backend checks whether the email or phone is already associated with
 * an existing student and reuses that profile instead of creating a duplicate.
 */
export class CreateGuestStudentDto {
  @ApiProperty({ example: 'Sok', minLength: 2, maxLength: 100 })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  firstName: string;

  @ApiProperty({ example: 'Dara', minLength: 2, maxLength: 100 })
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  lastName: string;

  @ApiPropertyOptional({ enum: StudentGender })
  @IsOptional()
  @IsEnum(StudentGender)
  gender?: StudentGender;

  @ApiPropertyOptional({ example: '2004-05-20' })
  @IsOptional()
  @IsDateString()
  dateOfBirth?: string;

  @ApiProperty({ example: 'sok.dara@example.com', maxLength: 255 })
  @IsEmail()
  @MaxLength(255)
  email: string;

  @ApiProperty({ example: '012345678', maxLength: 30 })
  @IsString()
  @MaxLength(30)
  @Matches(/^[0-9+\-\s()]*$/)
  phone: string;

  @ApiPropertyOptional({ example: 'Phnom Penh, Cambodia' })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  address?: string;

  @ApiPropertyOptional({ example: 'ABC Company', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  organization?: string;

  @ApiPropertyOptional({ example: 'Software Engineer', maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  position?: string;
}
