import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsOptional,
  IsUUID,
} from 'class-validator';

export class PromotionEligibilityDto {
  @ApiPropertyOptional({
    description: 'Courses eligible for this promotion.',
    type: [String],
    example: ['3f1c2a9e-7b4d-4c1a-9f2e-1a2b3c4d5e6f'],
  })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  courseIds?: string[];

  @ApiPropertyOptional({
    description: 'Course categories eligible for this promotion.',
    type: [String],
    example: ['8a7b6c5d-4e3f-4a2b-9c1d-0e1f2a3b4c5d'],
  })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  categoryIds?: string[];

  @ApiPropertyOptional({
    description: 'Batches eligible for this promotion.',
    type: [String],
    example: ['5e4d3c2b-1a0f-4e9d-8c7b-6a5f4e3d2c1b'],
  })
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(100)
  @IsUUID('4', { each: true })
  batchIds?: string[];
}
