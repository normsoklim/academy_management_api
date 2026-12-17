import { IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

/**
 * Purchase a membership for the student profile linked to the authenticated
 * user. The student ID is resolved from the account and never accepted from
 * the client.
 */
export class PurchaseMembershipDto {
  @IsUUID()
  planId: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
