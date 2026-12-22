import { IsEmail, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';

export class GuestRegistrationDto {
  @ApiProperty({ example: 'event-uuid' })
  @IsUUID()
  eventId: string;

  @ApiProperty({ example: 'John Smith' })
  @IsString()
  @MaxLength(200)
  fullName: string;

  @ApiProperty({ example: 'john@example.com' })
  @IsEmail()
  @MaxLength(255)
  email: string;

  @ApiPropertyOptional({ example: '+85512345678', maxLength: 30 })
  @IsOptional()
  @IsString()
  @MaxLength(30)
  phoneNumber?: string;

  @ApiPropertyOptional({ example: 'Any special requirements?' })
  @IsOptional()
  @IsString()
  registrationNote?: string;
}
