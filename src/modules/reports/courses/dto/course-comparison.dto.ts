import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsUUID,
} from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CourseComparisonDto {
  @ApiProperty({
    description: 'Course UUIDs to compare (2 to 10)',
  })
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(10)
  @IsUUID('4', { each: true })
  courseIds: string[];
}
