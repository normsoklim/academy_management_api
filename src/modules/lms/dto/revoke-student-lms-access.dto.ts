import {
  IsNotEmpty,
  IsString,
  MaxLength,
} from 'class-validator';

export class RevokeStudentLmsAccessDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  reason: string;
}
