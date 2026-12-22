import { IsUUID } from 'class-validator';

export class CourseProgressReportDto {
  @IsUUID()
  courseId: string;
}
