import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsPhoneNumber,
  IsString,
  IsUUID,
  IsOptional,
  Length,
  MaxLength,
  Matches,
} from 'class-validator';

/**
 * Guest enrollment request payload for visitors enrolling without an account.
 *
 * The client submits personal information and selects a batch. The backend
 * never trusts client-supplied pricing or status fields (`userId`,
 * `studentId`, `courseId`, `price`, `discountAmount`, `finalAmount`,
 * `paymentStatus`, `enrollmentStatus`) — all of those are derived from
 * trusted database data. The selected batch determines the course.
 *
 * A claimed `groupParticipantCount` is intentionally not accepted: a visitor
 * must not be able to claim a group discount simply by sending a number.
 * Group discounts are evaluated server-side from actual linked registrations
 * or a validated group registration record.
 */
export class GuestEnrollmentDto {
  @IsUUID()
  batchId: string;

  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(1, 100)
  @Matches(/^[\p{L}\p{M}\s'-]+$/u, {
    message: 'First name contains invalid characters.',
  })
  firstName: string;

  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @Length(1, 100)
  @Matches(/^[\p{L}\p{M}\s'-]+$/u, {
    message: 'Last name contains invalid characters.',
  })
  lastName: string;

  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(254)
  email: string;

  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsPhoneNumber('KH', {
    message: 'Please provide a valid Cambodian phone number.',
  })
  phoneNumber: string;

  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(255)
  organization?: string;

  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MaxLength(150)
  position?: string;

  @IsOptional()
  @Transform(({ value }) =>
    typeof value === 'string' ? value.trim().toUpperCase() : value,
  )
  @IsString()
  @MaxLength(50)
  @Matches(/^[A-Z0-9-]+$/, {
    message: 'Promotion code format is invalid.',
  })
  promoCode?: string;

  @IsBoolean()
  @IsIn([true], {
    message: 'You must accept the registration terms.',
  })
  acceptedTerms: boolean;
}
