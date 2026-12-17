import { IsDateString, IsOptional, IsString, MaxLength } from 'class-validator';

/**
 * Reserved for issuing a draft invoice separately. The initial invoice
 * workflow creates and issues an invoice in one step, so no endpoint uses
 * this DTO yet.
 */
export class IssueInvoiceDto {
  @IsOptional()
  @IsDateString()
  dueDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}
