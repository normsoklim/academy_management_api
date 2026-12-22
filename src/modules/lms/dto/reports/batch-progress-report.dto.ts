import { IsOptional, IsUUID } from 'class-validator';

export class BatchProgressReportDto {
  @IsUUID()
  batchId: string;

  @IsOptional()
  @IsUUID()
  courseId?: string;
}
