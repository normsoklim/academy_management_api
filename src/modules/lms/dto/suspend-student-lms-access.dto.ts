import {
  IsNotEmpty,
  IsString,
  MaxLength,
} from 'class-validator';

export class SuspendStudentLmsAccessDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason: string;
}
