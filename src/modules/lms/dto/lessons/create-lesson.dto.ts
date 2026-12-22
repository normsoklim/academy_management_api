import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

import { LessonType } from '../../enums/lesson-type.enum.js';

export class CreateLessonDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsEnum(LessonType)
  lessonType: LessonType;

  @IsOptional()
  @IsString()
  content?: string;

  @IsInt()
  @Min(0)
  @Max(10000)
  durationMinutes: number;

  @IsOptional()
  @IsBoolean()
  isRequired?: boolean;

  @IsInt()
  @Min(1)
  @Max(10000)
  displayOrder: number;
}
