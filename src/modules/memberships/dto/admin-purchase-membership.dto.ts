import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

/**
 * Administrative purchase on behalf of an explicit student. The endpoint
 * enforces an ALL data scope before this payload is used.
 */
export class AdminPurchaseMembershipDto {
  @IsUUID()
  studentId: string;

  @IsUUID()
  planId: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
