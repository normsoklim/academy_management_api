import { IsString, Length } from 'class-validator';

export class VoidInvoiceDto {
  @IsString()
  @Length(5, 1000)
  reason: string;
}
