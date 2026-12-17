import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds the payment provider (aba_payway / bakong / manual) to the payments
 * table so the payment channel (`method`) can be distinguished from the
 * company/processor (`provider`).
 *
 * Also replaces the method-only uniqueness on transaction_reference with a
 * provider+method+transaction_reference uniqueness, so the same provider
 * transaction reference cannot be reused while KHQR processed by different
 * providers (aba_payway vs bakong) can coexist.
 */
export class AddPaymentProvider1797500000000 implements MigrationInterface {
  name = 'AddPaymentProvider1797500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."payments_provider_enum" AS ENUM('aba_payway', 'bakong', 'manual')`,
    );

    // Backfill existing rows to 'manual' via the NOT NULL DEFAULT.
    await queryRunner.query(
      `ALTER TABLE "payments" ADD COLUMN "provider" "public"."payments_provider_enum" NOT NULL DEFAULT 'manual'`,
    );

    await queryRunner.query(`DROP INDEX "public"."UQ_payments_method_reference"`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_payments_provider_method_reference"
       ON "payments" ("provider", "method", "transaction_reference")
       WHERE "transaction_reference" IS NOT NULL`,
    );
    await queryRunner.query(`CREATE INDEX "IDX_payments_provider" ON "payments" ("provider")`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."IDX_payments_provider"`);
    await queryRunner.query(`DROP INDEX "public"."UQ_payments_provider_method_reference"`);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_payments_method_reference"
       ON "payments" ("method", "transaction_reference")
       WHERE "transaction_reference" IS NOT NULL`,
    );
    await queryRunner.query(`ALTER TABLE "payments" DROP COLUMN "provider"`);
    await queryRunner.query(`DROP TYPE "public"."payments_provider_enum"`);
  }
}