import {
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { DataSource } from 'typeorm';
import { randomBytes } from 'crypto';

/**
 * Generates certificate numbers in the format `CERT-{YEAR}-{SEQUENCE_PADDED_TO_5}`
 * (for example `CERT-2026-00001`) using a yearly counter table for concurrency-safe
 * atomic increments. Also generates cryptographically secure verification codes.
 *
 * The yearly counter table resets the sequence each calendar year instead of using
 * a single global PostgreSQL sequence.
 */
@Injectable()
export class CertificateIdentifierService {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * Returns the current year in the academy time zone (Asia/Phnom_Penh).
   */
  private getAcademyYear(): number {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Phnom_Penh',
      year: 'numeric',
    }).formatToParts(new Date());

    const year = Number(parts.find((part) => part.type === 'year')?.value);

    if (!Number.isInteger(year)) {
      throw new InternalServerErrorException(
        'Unable to determine the academy calendar year.',
      );
    }

    return year;
  }

  /**
   * Generates a sequential certificate number using an atomic upsert on the
   * yearly counter table. The database guarantees unique counter values even
   * under concurrent issuance.
   */
  async generateCertificateNumber(): Promise<string> {
    const year = this.getAcademyYear();

    const result: Array<{ last_number: string }> =
      await this.dataSource.query(
        `
        INSERT INTO "certificate_number_counters" (
          "year",
          "last_number"
        )
        VALUES ($1, 1)
        ON CONFLICT ("year")
        DO UPDATE SET
          "last_number" =
            "certificate_number_counters"."last_number" + 1
        RETURNING "last_number";
        `,
        [year],
      );

    const sequence = Number(result[0]?.last_number);

    if (!Number.isSafeInteger(sequence) || sequence < 1) {
      throw new InternalServerErrorException(
        'Unable to generate certificate number.',
      );
    }

    return `CERT-${year}-${String(sequence).padStart(5, '0')}`;
  }

  /**
   * Generates a cryptographically secure verification code using 256 bits of
   * random data, encoded as a 64-character hexadecimal string.
   */
  generateVerificationCode(): string {
    return randomBytes(32).toString('hex');
  }
}
