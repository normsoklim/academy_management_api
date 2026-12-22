import {
  IsInt,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class UploadLessonVideoDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  originalFilename: string;

  @IsString()
  @IsIn(['video/mp4', 'video/webm', 'video/quicktime'])
  mimeType: string;

  @IsInt()
  @Min(1)
  @Max(524288000)
  fileSizeBytes: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  durationSeconds?: number;
}
