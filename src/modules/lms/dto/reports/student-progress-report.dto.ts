import { IsOptional, IsUUID } from 'class-validator';

export class StudentProgressReportDto {
  @IsUUID()
  studentId: string;

  @IsOptional()
  @IsUUID()
  courseId?: string;

  @IsOptional()
  @IsUUID()
  batchId?: string;
}
