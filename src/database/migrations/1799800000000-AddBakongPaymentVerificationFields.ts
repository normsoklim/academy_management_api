import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds columns required for automatic Bakong payment verification:
 *
 * - expires_at: QR code expiration timestamp, used to stop polling after expiry.
 * - paid_at: timestamp when the payment was confirmed as PAID.
 * - transaction_hash: unique Bakong transaction hash, prevents duplicate
 *   crediting of the same payment.
 * - receiver_account_id: the merchant Bakong account that received the funds,
 *   used to validate that the transaction went to the correct recipient.
 */
export class AddBakongPaymentVerificationFields1799800000000 implements MigrationInterface {
  name = 'AddBakongPaymentVerificationFields1799800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "payments" ADD COLUMN "expires_at" timestamptz NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" ADD COLUMN "paid_at" timestamptz NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" ADD COLUMN "transaction_hash" varchar(255) NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" ADD COLUMN "receiver_account_id" varchar(255) NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_payments_expires_at" ON "payments" ("expires_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_payments_transaction_hash" ON "payments" ("transaction_hash")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_payments_transaction_hash" ON "payments" ("transaction_hash") WHERE "transaction_hash" IS NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."UQ_payments_transaction_hash"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_payments_transaction_hash"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_payments_expires_at"`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" DROP COLUMN "receiver_account_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" DROP COLUMN "transaction_hash"`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" DROP COLUMN "paid_at"`,
    );
    await queryRunner.query(
      `ALTER TABLE "payments" DROP COLUMN "expires_at"`,
    );
  }
}
