import {
  IsBoolean,
  IsDateString,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';

export class CreateAssignmentDto {
  @IsUUID()
  courseId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title: string;

  @IsString()
  @IsNotEmpty()
  description: string;

  @IsString()
  @IsOptional()
  @MaxLength(10000)
  instructions?: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  maxScore: number;

  @IsDateString()
  dueAt: string;

  @IsOptional()
  @IsBoolean()
  allowLateSubmission?: boolean;

  @IsOptional()
  @IsBoolean()
  allowResubmission?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(1)
  maxAttempts?: number;
}
