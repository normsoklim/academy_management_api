import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Adds the NONE discount type (used by GROUP promotions whose tiers carry
 * their own discount type) and the BOGO quantity configuration columns.
 *
 * The original CreatePromotionManagement migration was updated for fresh
 * installs; this migration brings databases that already ran the original
 * migration in line with the entity definitions.
 */
export class AddPromotionBogoColumns1798000001000
  implements MigrationInterface
{
  name = 'AddPromotionBogoColumns1798000001000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TYPE "public"."discount_type_enum" ADD VALUE IF NOT EXISTS 'NONE'`,
    );
    await queryRunner.query(
      `ALTER TABLE "promotions" ADD COLUMN IF NOT EXISTS "buy_quantity" integer`,
    );
    await queryRunner.query(
      `ALTER TABLE "promotions" ADD COLUMN IF NOT EXISTS "free_quantity" integer`,
    );
    await queryRunner.query(
      `ALTER TABLE "promotions" DROP CONSTRAINT IF EXISTS "CHK_promotions_bogo_quantities"`,
    );
    await queryRunner.query(
      `ALTER TABLE "promotions" ADD CONSTRAINT "CHK_promotions_bogo_quantities" CHECK (("buy_quantity" IS NULL OR "buy_quantity" >= 1) AND ("free_quantity" IS NULL OR "free_quantity" >= 1))`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "promotions" DROP CONSTRAINT IF EXISTS "CHK_promotions_bogo_quantities"`,
    );
    await queryRunner.query(
      `ALTER TABLE "promotions" DROP COLUMN IF EXISTS "free_quantity"`,
    );
    await queryRunner.query(
      `ALTER TABLE "promotions" DROP COLUMN IF EXISTS "buy_quantity"`,
    );
    // PostgreSQL does not support removing a value from an enum type.
    // The NONE value is left in place on rollback; it is harmless.
  }
}
