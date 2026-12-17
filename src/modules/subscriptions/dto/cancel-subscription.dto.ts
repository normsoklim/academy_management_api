import { IsBoolean, IsOptional, IsString, Length } from 'class-validator';

export class CancelSubscriptionDto {
  @IsString()
  @Length(5, 1000)
  reason: string;

  @IsOptional()
  @IsBoolean()
  cancelAtPeriodEnd?: boolean;
}
