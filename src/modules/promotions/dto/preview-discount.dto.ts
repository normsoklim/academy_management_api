import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsOptional,
  IsString,
  IsUUID,
  Length,
  MaxLength,
  MinLength,
} from 'class-validator';

const normalizeCode = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

export class PreviewDiscountDto {
  @ApiProperty({
    description: 'Batch being enrolled in. The backend loads the price from the database.',
    example: '5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b',
  })
  @IsUUID('4')
  batchId: string;

  @ApiPropertyOptional({
    description: 'Optional promo code entered during enrollment.',
    example: 'EARLY20',
    minLength: 3,
    maxLength: 50,
  })
  @IsOptional()
  @Transform(normalizeCode)
  @IsString()
  @Length(3, 50)
  promoCode?: string;

  @ApiPropertyOptional({
    description:
      'Optional grouped registration identifier used to evaluate group discounts.',
    example: 'group-2026-0001',
    minLength: 1,
    maxLength: 100,
  })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  groupRegistrationId?: string;
}
