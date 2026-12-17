import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

export class SubscribeDto {
  @IsUUID()
  planId: string;

  /**
   * Administrative only: an authorized user with ALL data scope may subscribe
   * on behalf of a specific student. Students never control this field.
   */
  @IsOptional()
  @IsUUID()
  studentId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
