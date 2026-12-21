import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePromotionManagement1798000000000
  implements MigrationInterface
{
  name = 'CreatePromotionManagement1798000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."promotion_type_enum" AS ENUM('PERCENTAGE', 'FIXED_AMOUNT', 'BOGO', 'GROUP', 'EARLY_BIRD')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."discount_type_enum" AS ENUM('NONE', 'PERCENTAGE', 'FIXED_AMOUNT', 'BOGO')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."promotion_status_enum" AS ENUM('DRAFT', 'SCHEDULED', 'ACTIVE', 'EXPIRED', 'DISABLED')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."promotion_usage_status_enum" AS ENUM('RESERVED', 'APPLIED', 'RELEASED')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."discount_source_enum" AS ENUM('PROMOTION', 'MEMBERSHIP')`,
    );

    await queryRunner.query(`
      CREATE TABLE "promotions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "name" character varying(150) NOT NULL,
        "code" character varying(50),
        "description" text,
        "type" "public"."promotion_type_enum" NOT NULL,
        "discount_type" "public"."discount_type_enum" NOT NULL,
        "discount_value" numeric(12,2),
        "currency" character varying(3) NOT NULL DEFAULT 'USD',
        "start_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        "end_at" TIMESTAMP WITH TIME ZONE NOT NULL,
        "min_quantity" integer,
        "min_order_amount" numeric(12,2),
        "max_discount_amount" numeric(12,2),
        "usage_limit" integer,
        "usage_limit_per_user" integer,
        "buy_quantity" integer,
        "free_quantity" integer,
        "priority" integer NOT NULL DEFAULT 0,
        "status" "public"."promotion_status_enum" NOT NULL DEFAULT 'DRAFT',
        "created_by" uuid,
        "updated_by" uuid,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_promotions_id" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_promotions_discount_value" CHECK ("discount_value" IS NULL OR "discount_value" >= 0),
        CONSTRAINT "CHK_promotions_validity" CHECK ("end_at" > "start_at"),
        CONSTRAINT "CHK_promotions_usage_limits" CHECK (("usage_limit" IS NULL OR "usage_limit" >= 0) AND ("usage_limit_per_user" IS NULL OR "usage_limit_per_user" >= 0)),
        CONSTRAINT "CHK_promotions_bogo_quantities" CHECK (("buy_quantity" IS NULL OR "buy_quantity" >= 1) AND ("free_quantity" IS NULL OR "free_quantity" >= 1))
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_promotions_code" ON "promotions" ("code")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_promotions_status" ON "promotions" ("status")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_promotions_validity" ON "promotions" ("start_at", "end_at")`,
    );
    await queryRunner.query(
      `ALTER TABLE "promotions" ADD CONSTRAINT "FK_promotions_created_by" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "promotions" ADD CONSTRAINT "FK_promotions_updated_by" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );

    await queryRunner.query(`
      CREATE TABLE "promotion_courses" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "promotion_id" uuid NOT NULL,
        "course_id" uuid NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_promotion_courses_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_promotion_courses_promotion_course" ON "promotion_courses" ("promotion_id", "course_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_promotion_courses_course_id" ON "promotion_courses" ("course_id")`,
    );
    await queryRunner.query(
      `ALTER TABLE "promotion_courses" ADD CONSTRAINT "FK_promotion_courses_promotion" FOREIGN KEY ("promotion_id") REFERENCES "promotions"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "promotion_courses" ADD CONSTRAINT "FK_promotion_courses_course" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );

    await queryRunner.query(`
      CREATE TABLE "promotion_categories" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "promotion_id" uuid NOT NULL,
        "category_id" uuid NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_promotion_categories_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_promotion_categories_promotion_category" ON "promotion_categories" ("promotion_id", "category_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_promotion_categories_category_id" ON "promotion_categories" ("category_id")`,
    );
    await queryRunner.query(
      `ALTER TABLE "promotion_categories" ADD CONSTRAINT "FK_promotion_categories_promotion" FOREIGN KEY ("promotion_id") REFERENCES "promotions"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "promotion_categories" ADD CONSTRAINT "FK_promotion_categories_category" FOREIGN KEY ("category_id") REFERENCES "course_categories"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );

    await queryRunner.query(`
      CREATE TABLE "promotion_batches" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "promotion_id" uuid NOT NULL,
        "batch_id" uuid NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_promotion_batches_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_promotion_batches_promotion_batch" ON "promotion_batches" ("promotion_id", "batch_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_promotion_batches_batch_id" ON "promotion_batches" ("batch_id")`,
    );
    await queryRunner.query(
      `ALTER TABLE "promotion_batches" ADD CONSTRAINT "FK_promotion_batches_promotion" FOREIGN KEY ("promotion_id") REFERENCES "promotions"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "promotion_batches" ADD CONSTRAINT "FK_promotion_batches_batch" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );

    await queryRunner.query(`
      CREATE TABLE "promotion_group_tiers" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "promotion_id" uuid NOT NULL,
        "min_participants" integer NOT NULL,
        "max_participants" integer,
        "discount_type" "public"."discount_type_enum" NOT NULL,
        "discount_value" numeric(12,2) NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_promotion_group_tiers_id" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_promotion_group_tiers_min_participants" CHECK ("min_participants" > 0),
        CONSTRAINT "CHK_promotion_group_tiers_max_participants" CHECK ("max_participants" IS NULL OR "max_participants" >= "min_participants"),
        CONSTRAINT "CHK_promotion_group_tiers_discount_value" CHECK ("discount_value" >= 0)
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_promotion_group_tiers_promotion_quantity" ON "promotion_group_tiers" ("promotion_id", "min_participants")`,
    );
    await queryRunner.query(
      `ALTER TABLE "promotion_group_tiers" ADD CONSTRAINT "FK_promotion_group_tiers_promotion" FOREIGN KEY ("promotion_id") REFERENCES "promotions"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );

    await queryRunner.query(`
      CREATE TABLE "promotion_usages" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "promotion_id" uuid NOT NULL,
        "user_id" uuid NOT NULL,
        "enrollment_id" uuid,
        "status" "public"."promotion_usage_status_enum" NOT NULL DEFAULT 'RESERVED',
        "discount_amount" numeric(12,2) NOT NULL,
        "reserved_at" TIMESTAMP WITH TIME ZONE,
        "applied_at" TIMESTAMP WITH TIME ZONE,
        "released_at" TIMESTAMP WITH TIME ZONE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_promotion_usages_id" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_promotion_usages_discount_amount" CHECK ("discount_amount" >= 0)
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_promotion_usages_promotion_status" ON "promotion_usages" ("promotion_id", "status")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_promotion_usages_user" ON "promotion_usages" ("promotion_id", "user_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_promotion_usages_enrollment_id" ON "promotion_usages" ("enrollment_id")`,
    );
    await queryRunner.query(
      `ALTER TABLE "promotion_usages" ADD CONSTRAINT "FK_promotion_usages_promotion" FOREIGN KEY ("promotion_id") REFERENCES "promotions"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "promotion_usages" ADD CONSTRAINT "FK_promotion_usages_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "promotion_usages" ADD CONSTRAINT "FK_promotion_usages_enrollment" FOREIGN KEY ("enrollment_id") REFERENCES "enrollments"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );

    await queryRunner.query(`
      CREATE TABLE "enrollment_discount_snapshots" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "enrollment_id" uuid NOT NULL,
        "promotion_id" uuid,
        "discount_source" "public"."discount_source_enum" NOT NULL,
        "promotion_name" character varying(150) NOT NULL,
        "promotion_code" character varying(50),
        "discount_type" "public"."discount_type_enum" NOT NULL,
        "discount_value" numeric(12,2) NOT NULL,
        "original_amount" numeric(12,2) NOT NULL,
        "discount_amount" numeric(12,2) NOT NULL,
        "final_amount" numeric(12,2) NOT NULL,
        "currency" character varying(3) NOT NULL,
        "calculation_details" jsonb,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_enrollment_discount_snapshots_id" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_enrollment_discount_snapshots_amounts" CHECK ("original_amount" >= 0 AND "discount_amount" >= 0 AND "final_amount" >= 0 AND "discount_amount" <= "original_amount")
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_enrollment_discount_snapshots_enrollment" ON "enrollment_discount_snapshots" ("enrollment_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_enrollment_discount_snapshots_promotion_id" ON "enrollment_discount_snapshots" ("promotion_id")`,
    );
    await queryRunner.query(
      `ALTER TABLE "enrollment_discount_snapshots" ADD CONSTRAINT "FK_enrollment_discount_snapshots_enrollment" FOREIGN KEY ("enrollment_id") REFERENCES "enrollments"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "enrollment_discount_snapshots" ADD CONSTRAINT "FK_enrollment_discount_snapshots_promotion" FOREIGN KEY ("promotion_id") REFERENCES "promotions"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "enrollment_discount_snapshots" DROP CONSTRAINT "FK_enrollment_discount_snapshots_promotion"`,
    );
    await queryRunner.query(
      `ALTER TABLE "enrollment_discount_snapshots" DROP CONSTRAINT "FK_enrollment_discount_snapshots_enrollment"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_enrollment_discount_snapshots_promotion_id"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."UQ_enrollment_discount_snapshots_enrollment"`,
    );
    await queryRunner.query(`DROP TABLE "enrollment_discount_snapshots"`);

    await queryRunner.query(
      `ALTER TABLE "promotion_usages" DROP CONSTRAINT "FK_promotion_usages_enrollment"`,
    );
    await queryRunner.query(
      `ALTER TABLE "promotion_usages" DROP CONSTRAINT "FK_promotion_usages_user"`,
    );
    await queryRunner.query(
      `ALTER TABLE "promotion_usages" DROP CONSTRAINT "FK_promotion_usages_promotion"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_promotion_usages_enrollment_id"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_promotion_usages_user"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_promotion_usages_promotion_status"`,
    );
    await queryRunner.query(`DROP TABLE "promotion_usages"`);

    await queryRunner.query(
      `ALTER TABLE "promotion_group_tiers" DROP CONSTRAINT "FK_promotion_group_tiers_promotion"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_promotion_group_tiers_promotion_quantity"`,
    );
    await queryRunner.query(`DROP TABLE "promotion_group_tiers"`);

    await queryRunner.query(
      `ALTER TABLE "promotion_batches" DROP CONSTRAINT "FK_promotion_batches_batch"`,
    );
    await queryRunner.query(
      `ALTER TABLE "promotion_batches" DROP CONSTRAINT "FK_promotion_batches_promotion"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_promotion_batches_batch_id"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."UQ_promotion_batches_promotion_batch"`,
    );
    await queryRunner.query(`DROP TABLE "promotion_batches"`);

    await queryRunner.query(
      `ALTER TABLE "promotion_categories" DROP CONSTRAINT "FK_promotion_categories_category"`,
    );
    await queryRunner.query(
      `ALTER TABLE "promotion_categories" DROP CONSTRAINT "FK_promotion_categories_promotion"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_promotion_categories_category_id"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."UQ_promotion_categories_promotion_category"`,
    );
    await queryRunner.query(`DROP TABLE "promotion_categories"`);

    await queryRunner.query(
      `ALTER TABLE "promotion_courses" DROP CONSTRAINT "FK_promotion_courses_course"`,
    );
    await queryRunner.query(
      `ALTER TABLE "promotion_courses" DROP CONSTRAINT "FK_promotion_courses_promotion"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_promotion_courses_course_id"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."UQ_promotion_courses_promotion_course"`,
    );
    await queryRunner.query(`DROP TABLE "promotion_courses"`);

    await queryRunner.query(
      `ALTER TABLE "promotions" DROP CONSTRAINT "FK_promotions_updated_by"`,
    );
    await queryRunner.query(
      `ALTER TABLE "promotions" DROP CONSTRAINT "FK_promotions_created_by"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_promotions_validity"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_promotions_status"`);
    await queryRunner.query(`DROP INDEX "public"."UQ_promotions_code"`);
    await queryRunner.query(`DROP TABLE "promotions"`);

    await queryRunner.query(`DROP TYPE "public"."discount_source_enum"`);
    await queryRunner.query(
      `DROP TYPE "public"."promotion_usage_status_enum"`,
    );
    await queryRunner.query(`DROP TYPE "public"."promotion_status_enum"`);
    await queryRunner.query(`DROP TYPE "public"."discount_type_enum"`);
    await queryRunner.query(`DROP TYPE "public"."promotion_type_enum"`);
  }
}
