import {
  ArrayMinSize,
  IsArray,
  IsUUID,
} from 'class-validator';

export class ReorderLessonsDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  lessonIds: string[];
}
