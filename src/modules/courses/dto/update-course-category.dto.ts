import { PartialType } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

import { CreateCourseCategoryDto } from './create-course-category.dto.js';

export class UpdateCourseCategoryDto extends PartialType(
  CreateCourseCategoryDto,
) {
  @ApiPropertyOptional({
    description:
      'Deactivate a category instead of deleting it when courses reference it.',
  })
  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
