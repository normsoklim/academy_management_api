import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Step 9.12.7: indexes supporting promotion usage reporting.
 *
 * - Redemption history and per-promotion date filters read by promotion and
 *   reserved_at.
 * - Overall usage overview date filters read by status and reserved_at.
 * - Applied discount totals read by status and applied_at.
 */
export class AddPromotionUsageReportingIndexes1798000003000
  implements MigrationInterface
{
  name = 'AddPromotionUsageReportingIndexes1798000003000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_promotion_usages_promotion_reserved_at" ON "promotion_usages" ("promotion_id", "reserved_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_promotion_usages_status_reserved_at" ON "promotion_usages" ("status", "reserved_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_promotion_usages_status_applied_at" ON "promotion_usages" ("status", "applied_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "public"."IDX_promotion_usages_status_applied_at"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "public"."IDX_promotion_usages_status_reserved_at"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "public"."IDX_promotion_usages_promotion_reserved_at"`,
    );
  }
}
