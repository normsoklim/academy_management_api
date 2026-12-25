import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds the bakong_md5 column to the payments table so the MD5 hash from the
 * generated KHQR can be stored and later used to verify transaction status
 * via Bakong's check_transaction_by_md5 API.
 */
export class AddBakongMd5ToPayments1799700000000 implements MigrationInterface {
  name = 'AddBakongMd5ToPayments1799700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "payments" ADD COLUMN "bakong_md5" varchar(255) NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_payments_bakong_md5" ON "payments" ("bakong_md5")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."IDX_payments_bakong_md5"`);
    await queryRunner.query(
      `ALTER TABLE "payments" DROP COLUMN "bakong_md5"`,
    );
  }
}
