import {
  IsBoolean,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class UpdateFeatureSettingsDto {
  @IsObject()
  features: Record<string, boolean>;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  changeReason?: string;
}
