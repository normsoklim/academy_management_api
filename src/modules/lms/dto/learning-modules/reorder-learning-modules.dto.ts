import {
  ArrayMinSize,
  IsArray,
  IsUUID,
} from 'class-validator';

export class ReorderLearningModulesDto {
  @IsArray()
  @ArrayMinSize(1)
  @IsUUID('4', { each: true })
  moduleIds: string[];
}
