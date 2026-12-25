import {
  IsBoolean,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class UpdateIntegrationSettingsDto {
  @IsOptional()
  @IsBoolean()
  googleOauthEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  microsoftOauthEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  googleLoginEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  microsoftLoginEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  googleRegistrationEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  microsoftRegistrationEnabled?: boolean;

  @IsOptional()
  @IsBoolean()
  healthCheckEnabled?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  changeReason?: string;
}
