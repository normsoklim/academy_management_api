import {
  IsDateString,
  IsNotEmpty,
} from 'class-validator';

export class ExtendStudentLmsAccessDto {
  @IsDateString()
  @IsNotEmpty()
  accessUntil: string;
}
