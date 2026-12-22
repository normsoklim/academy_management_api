import {
  IsString,
  MaxLength,
} from 'class-validator';

export class RestoreStudentLmsAccessDto {
  @IsString()
  @MaxLength(500)
  reason?: string;
}
