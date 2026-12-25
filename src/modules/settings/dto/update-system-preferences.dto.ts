import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class UpdateSystemPreferencesDto {
  @IsOptional()
  @IsString()
  @MaxLength(100)
  timezone?: string;

  @IsOptional()
  @IsIn(['en', 'km'])
  language?: string;

  @IsOptional()
  @IsIn([
    'DD/MM/YYYY',
    'MM/DD/YYYY',
    'YYYY-MM-DD',
  ])
  dateFormat?: string;

  @IsOptional()
  @IsIn(['12H', '24H'])
  timeFormat?: string;

  @IsOptional()
  @IsIn(['USD', 'KHR'])
  currency?: string;

  @IsOptional()
  @IsIn(['en-US', 'en-GB', 'km-KH'])
  numberFormat?: string;

  @IsOptional()
  @IsInt()
  @Min(5)
  @Max(100)
  defaultPageSize?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  changeReason?: string;
}
