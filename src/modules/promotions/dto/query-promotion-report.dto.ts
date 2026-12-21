import {
  IsDateString,
  IsOptional,
} from 'class-validator';

export class QueryPromotionReportDto {
  @IsOptional()
  @IsDateString()
  fromDate?: string;

  @IsOptional()
  @IsDateString()
  toDate?: string;
}
