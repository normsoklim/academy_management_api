import {
  IsEmail,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

import { StudentGender } from '../../students/enums/student-gender.enum.js';

/**
 * Guest enrollment submission payload.
 *
 * The client submits personal information and selects a batch. The backend
 * never trusts `studentId`, `originalPrice`, `discountAmount`, or
 * `finalPrice` from the client — all pricing is recalculated from trusted
 * database data using the Step 9.12 promotion engine.
 */
export class CreateGuestEnrollmentDto {
  @ApiProperty({
    description: 'Batch being enrolled in. The backend loads the price from the database.',
    example: '5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b',
  })
  @IsUUID()
  batchId: string;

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
  @IsString()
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

  @ApiPropertyOptional({
    description: 'Optional promotion code entered during enrollment.',
    example: 'EARLY20',
    minLength: 3,
    maxLength: 50,
  })
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(50)
  promoCode?: string;

  @ApiPropertyOptional({
    description:
      'Optional number of participants in a grouped registration used to evaluate group-tier discounts.',
    example: 3,
    minimum: 2,
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  groupParticipantCount?: string;

  @ApiPropertyOptional({
    description: 'Internal notes for the enrollment.',
    maxLength: 1000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
