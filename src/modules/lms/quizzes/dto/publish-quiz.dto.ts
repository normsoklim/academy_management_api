import { IsOptional, IsString, MaxLength } from 'class-validator';

export class PublishQuizDto {
  @IsOptional()
  @IsString()
  @MaxLength(500)
  publicationNote?: string;
}
