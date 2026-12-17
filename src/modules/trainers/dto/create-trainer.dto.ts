import {
  IsDateString,
  IsEmail,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { StudentGender } from '../../students/enums/student-gender.enum.js';
import { TrainerEmploymentType } from '../enums/trainer-employment-type.enum.js';

export class CreateTrainerDto {
  @ApiProperty({ example: 'Dara', maxLength: 100 })
  @IsString()
  @MaxLength(100)
  firstName: string;

  @ApiProperty({ example: 'Sok', maxLength: 100 })
  @IsString()
  @MaxLength(100)
  lastName: string;

  @ApiPropertyOptional({ enum: StudentGender })
  @IsOptional()
  @IsEnum(StudentGender)
  gender?: StudentGender;

  @ApiPropertyOptional({ example: '1995-05-20' })
  @IsOptional()
  @IsDateString()
  dateOfBirth?: string;

  @ApiPropertyOptional({
    example: 'dara.trainer@example.com',
    maxLength: 255,
  })
  @IsOptional()
  @IsEmail()
  @MaxLength(255)
  email?: string;

  @ApiPropertyOptional({ example: '012345678', maxLength: 30 })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  @Matches(/^[0-9+\-\s()]*$/)
  phone?: string;

  @ApiPropertyOptional({ example: 'Phnom Penh, Cambodia' })
  @IsOptional()
  @IsString()
  address?: string;

  @ApiPropertyOptional({
    example: 'Bachelor of Information Technology',
    maxLength: 200,
  })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  qualification?: string;

  @ApiPropertyOptional({ example: 'Web Development', maxLength: 255 })
  @IsOptional()
  @IsString()
  @MaxLength(255)
  specialization?: string;

  @ApiPropertyOptional({ example: 5, minimum: 0, maximum: 60 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(60)
  experienceYears?: number;

  @ApiPropertyOptional({
    example: 'Experienced web development instructor.',
  })
  @IsOptional()
  @IsString()
  bio?: string;

  @ApiPropertyOptional({ enum: TrainerEmploymentType })
  @IsOptional()
  @IsEnum(TrainerEmploymentType)
  employmentType?: TrainerEmploymentType;

  @ApiPropertyOptional({ example: '2026-12-01' })
  @IsOptional()
  @IsDateString()
  hireDate?: string;

  @ApiPropertyOptional({ example: 'Experienced programming trainer' })
  @IsOptional()
  @IsString()
  notes?: string;

  @ApiPropertyOptional({
    description: 'Optional login account to link to this profile',
  })
  @IsOptional()
  @IsUUID()
  userId?: string;
}
