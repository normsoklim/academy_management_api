import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Step 9.12.6: promotion usage reservation & enrollment discount snapshot.
 *
 * - Adds NONE to the discount_source enum so snapshots can record enrollments
 *   without any discount.
 * - Enforces one promotion usage row per enrollment through a partial unique
 *   index (legacy rows may have a NULL enrollment_id).
 * - Adds the (user_id, status) lookup index used by per-user usage limits.
 *
 * The one-snapshot-per-enrollment unique index already exists from
 * 1798000000000-CreatePromotionManagement.
 */
export class AddPromotionUsageReservation1798000002000
  implements MigrationInterface
{
  name = 'AddPromotionUsageReservation1798000002000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "public"."discount_source_enum" ADD VALUE IF NOT EXISTS 'NONE'`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_promotion_usages_enrollment" ON "promotion_usages" ("enrollment_id") WHERE "enrollment_id" IS NOT NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_promotion_usages_user_status" ON "promotion_usages" ("user_id", "status")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_promotion_usages_user_status"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."UQ_promotion_usages_enrollment"`,
    );
    // PostgreSQL does not support removing a single enum value. The NONE
    // value is left in place on rollback; it is harmless.
  }
}
