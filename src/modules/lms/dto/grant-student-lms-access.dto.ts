import {
  IsDateString,
  IsOptional,
  IsUUID,
} from 'class-validator';

export class GrantStudentLmsAccessDto {
  @IsUUID()
  enrollmentId: string;

  @IsOptional()
  @IsDateString()
  accessUntil?: string;
}
