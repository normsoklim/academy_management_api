import {
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class PublishQuizResultDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  publicationNote?: string;
}
