import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsNumberString,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

import { MembershipDuration } from '../enums/membership-duration.enum.js';

export class CreateMembershipPlanDto {
  @IsString()
  @Length(2, 50)
  code: string;

  @IsString()
  @Length(2, 150)
  name: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  description?: string;

  @IsEnum(MembershipDuration)
  durationType: MembershipDuration;

  @ValidateIf(
    (dto: CreateMembershipPlanDto) =>
      dto.durationType === MembershipDuration.CUSTOM,
  )
  @IsInt()
  @Min(1)
  @Max(3650)
  durationDays?: number;

  @IsNumberString()
  price: string;

  @IsString()
  @Length(3, 3)
  currency: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsBoolean()
  isPublic?: boolean;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(10000)
  sortOrder?: number;
}
