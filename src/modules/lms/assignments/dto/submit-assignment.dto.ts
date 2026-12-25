import {
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class SubmitAssignmentDto {
  @IsOptional()
  @IsString()
  @MaxLength(20000)
  textContent?: string;
}
