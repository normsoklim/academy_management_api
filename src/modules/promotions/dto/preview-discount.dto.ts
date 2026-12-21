import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Min,
} from 'class-validator';

const normalizeCode = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim().toUpperCase() : value;

export class PreviewDiscountDto {
  @ApiProperty({
    description:
      'Batch being enrolled in. The backend loads the price from the database.',
    example: '5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b',
  })
  @IsUUID()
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
      'Optional number of participants in a grouped registration used to evaluate group-tier discounts.',
    example: 3,
    minimum: 2,
  })
  @IsOptional()
  @IsInt()
  @Min(2)
  groupParticipantCount?: number;
}
