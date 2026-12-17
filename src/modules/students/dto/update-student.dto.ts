import { PartialType } from '@nestjs/swagger';
import { IsEnum, IsOptional } from 'class-validator';

import { CreateStudentDto } from './create-student.dto.js';
import { StudentStatus } from '../enums/student-status.enum.js';

export class UpdateStudentDto extends PartialType(CreateStudentDto) {
  @IsOptional()
  @IsEnum(StudentStatus)
  status?: StudentStatus;
}
