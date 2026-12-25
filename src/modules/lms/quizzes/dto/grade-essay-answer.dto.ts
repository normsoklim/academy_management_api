import {
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';

export class GradeEssayAnswerDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  marksObtained: number;

  @IsOptional()
  @IsString()
  @MaxLength(5000)
  feedback?: string;
}
