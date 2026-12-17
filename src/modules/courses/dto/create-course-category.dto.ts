import {
  IsOptional,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateCourseCategoryDto {
  @ApiProperty({ example: 'Web Development', maxLength: 100 })
  @IsString()
  @MaxLength(100)
  name: string;

  @ApiProperty({
    description: 'Uppercase code, for example WEB_DEVELOPMENT',
    example: 'WEB_DEVELOPMENT',
    maxLength: 50,
  })
  @IsString()
  @MaxLength(50)
  @Matches(/^[A-Z][A-Z0-9_]*$/, {
    message:
      'code must start with an uppercase letter and contain only uppercase letters, digits, and underscores.',
  })
  code: string;

  @ApiPropertyOptional({
    example: 'Courses related to modern web development.',
  })
  @IsOptional()
  @IsString()
  description?: string;
}
