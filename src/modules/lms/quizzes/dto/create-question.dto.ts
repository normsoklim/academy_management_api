import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

import { QuizQuestionType } from '../../enums/quiz-question-type.enum.js';

export class CreateQuestionOptionDto {
  @IsString()
  @MaxLength(1000)
  optionText: string;

  @IsOptional()
  @IsBoolean()
  isCorrect?: boolean;

  @IsOptional()
  @IsNumber()
  displayOrder?: number;
}

export class CreateQuestionDto {
  @IsString()
  @MaxLength(5000)
  questionText: string;

  @IsEnum(QuizQuestionType)
  questionType: QuizQuestionType;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  marks: number;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  explanation?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CreateQuestionOptionDto)
  options?: CreateQuestionOptionDto[];

  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  @MaxLength(500, { each: true })
  acceptedAnswers?: string[];

  @IsOptional()
  @IsBoolean()
  caseSensitive?: boolean;
}
