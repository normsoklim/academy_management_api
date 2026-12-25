import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class UpdateEmailSettingsDto {
  @IsOptional()
  @IsBoolean()
  enabled?: boolean;

  @IsOptional()
  @IsIn(['SMTP', 'SENDGRID', 'RESEND'])
  provider?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  senderName?: string;

  @IsOptional()
  @IsEmail()
  senderAddress?: string;

  @IsOptional()
  @IsEmail()
  replyTo?: string;

  @IsOptional()
  @IsBoolean()
  requireVerification?: boolean;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  changeReason?: string;
}
