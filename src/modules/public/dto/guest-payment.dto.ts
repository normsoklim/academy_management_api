import { IsIn } from 'class-validator';

export class GuestPaymentDto {
  @IsIn(['BAKONG', 'ABA_PAYWAY'])
  provider: 'BAKONG' | 'ABA_PAYWAY';
}
