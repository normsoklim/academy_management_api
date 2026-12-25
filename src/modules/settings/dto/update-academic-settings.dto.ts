import {
  IsBoolean,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class UpdateAcademicSettingsDto {
  @IsOptional()
  @IsUUID()
  defaultYearId?: string;

  @IsOptional()
  @IsUUID()
  defaultSemesterId?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(12)
  yearStartMonth?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(4)
  semesterCount?: number;

  @IsOptional()
  @IsBoolean()
  allowEnrollment?: boolean;

  @IsOptional()
  @IsObject()
  calendarConfig?: Record<string, unknown>;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  changeReason?: string;
}
