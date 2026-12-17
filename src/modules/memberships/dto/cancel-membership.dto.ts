import { IsString, Length } from 'class-validator';

export class CancelMembershipDto {
  @IsString()
  @Length(5, 1000)
  reason: string;
}
