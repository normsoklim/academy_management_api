import {
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class UpdateStorageSettingsDto {
  @IsOptional()
  @IsIn(['CLOUDFLARE_R2'])
  provider?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(500)
  maxFileSizeMb?: number;

  @IsOptional()
  @IsArray()
  @ArrayNotEmpty()
  @IsString({ each: true })
  @MaxLength(100, { each: true })
  allowedMimeTypes?: string[];

  @IsOptional()
  @IsBoolean()
  privateByDefault?: boolean;

  @IsOptional()
  @IsBoolean()
  allowPublicFiles?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  changeReason?: string;
}
