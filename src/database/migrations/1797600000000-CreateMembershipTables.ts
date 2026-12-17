import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateMembershipTables1797600000000
  implements MigrationInterface
{
  name = 'CreateMembershipTables1797600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."membership_duration_enum" AS ENUM('monthly', 'quarterly', 'yearly', 'custom', 'lifetime')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."student_memberships_status_enum" AS ENUM('pending_payment', 'active', 'expired', 'cancelled', 'suspended')`,
    );

    await queryRunner.query(`
      CREATE TABLE "membership_plans" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "code" character varying(50) NOT NULL,
        "name" character varying(150) NOT NULL,
        "description" text,
        "duration_type" "public"."membership_duration_enum" NOT NULL,
        "duration_days" integer,
        "price" numeric(12,2) NOT NULL,
        "currency" character varying(3) NOT NULL DEFAULT 'USD',
        "is_active" boolean NOT NULL DEFAULT true,
        "is_public" boolean NOT NULL DEFAULT true,
        "sort_order" integer NOT NULL DEFAULT 0,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_membership_plans" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_membership_plans_code" ON "membership_plans" ("code")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_membership_plans_name" ON "membership_plans" ("name")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_membership_plans_active_public" ON "membership_plans" ("is_active", "is_public")`,
    );

    await queryRunner.query(`
      CREATE TABLE "membership_benefits" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "code" character varying(50) NOT NULL,
        "name" character varying(150) NOT NULL,
        "description" text,
        "is_active" boolean NOT NULL DEFAULT true,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_membership_benefits" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_membership_benefits_code" ON "membership_benefits" ("code")`,
    );

    await queryRunner.query(`
      CREATE TABLE "membership_plan_benefits" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "plan_id" uuid NOT NULL,
        "benefit_id" uuid NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_membership_plan_benefits" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_membership_plan_benefits_plan_benefit" ON "membership_plan_benefits" ("plan_id", "benefit_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE "student_memberships" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "membership_number" character varying(50) NOT NULL,
        "student_id" uuid NOT NULL,
        "plan_id" uuid NOT NULL,
        "status" "public"."student_memberships_status_enum" NOT NULL DEFAULT 'pending_payment',
        "plan_name" character varying(150) NOT NULL,
        "duration_type" "public"."membership_duration_enum" NOT NULL,
        "duration_days" integer,
        "price" numeric(12,2) NOT NULL,
        "currency" character varying(3) NOT NULL,
        "start_date" date,
        "end_date" date,
        "auto_renew" boolean NOT NULL DEFAULT false,
        "activated_at" TIMESTAMP WITH TIME ZONE,
        "cancelled_at" TIMESTAMP WITH TIME ZONE,
        "cancel_reason" text,
        "created_by" uuid,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_student_memberships" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_student_memberships_membership_number" ON "student_memberships" ("membership_number")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_student_memberships_student_status" ON "student_memberships" ("student_id", "status")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_student_memberships_end_date" ON "student_memberships" ("end_date")`,
    );

    await queryRunner.query(`
      CREATE TABLE "membership_status_history" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "membership_id" uuid NOT NULL,
        "old_status" "public"."student_memberships_status_enum",
        "new_status" "public"."student_memberships_status_enum" NOT NULL,
        "changed_by" uuid,
        "reason" text,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_membership_status_history" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_membership_status_history_membership_id" ON "membership_status_history" ("membership_id")`,
    );

    await queryRunner.query(`
      ALTER TABLE "membership_plan_benefits"
      ADD CONSTRAINT "FK_membership_plan_benefits_plan"
      FOREIGN KEY ("plan_id") REFERENCES "membership_plans"("id")
      ON DELETE CASCADE ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "membership_plan_benefits"
      ADD CONSTRAINT "FK_membership_plan_benefits_benefit"
      FOREIGN KEY ("benefit_id") REFERENCES "membership_benefits"("id")
      ON DELETE RESTRICT ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "student_memberships"
      ADD CONSTRAINT "FK_student_memberships_student"
      FOREIGN KEY ("student_id") REFERENCES "students"("id")
      ON DELETE RESTRICT ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "student_memberships"
      ADD CONSTRAINT "FK_student_memberships_plan"
      FOREIGN KEY ("plan_id") REFERENCES "membership_plans"("id")
      ON DELETE RESTRICT ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "student_memberships"
      ADD CONSTRAINT "FK_student_memberships_created_by"
      FOREIGN KEY ("created_by") REFERENCES "users"("id")
      ON DELETE SET NULL ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "membership_status_history"
      ADD CONSTRAINT "FK_membership_status_history_membership"
      FOREIGN KEY ("membership_id") REFERENCES "student_memberships"("id")
      ON DELETE CASCADE ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "membership_status_history"
      ADD CONSTRAINT "FK_membership_status_history_changed_by"
      FOREIGN KEY ("changed_by") REFERENCES "users"("id")
      ON DELETE SET NULL ON UPDATE NO ACTION
    `);

    await queryRunner.query(
      `CREATE SEQUENCE "membership_number_seq" START WITH 1`,
    );

    // Generalize invoices so a bill can belong to either an enrollment or a
    // student membership, never both and never neither.
    await queryRunner.query(
      `ALTER TABLE "invoices" ALTER COLUMN "enrollment_id" DROP NOT NULL`,
    );
    await queryRunner.query(`ALTER TABLE "invoices" ADD "student_id" uuid`);
    await queryRunner.query(
      `ALTER TABLE "invoices" ADD "student_membership_id" uuid`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."UQ_invoices_enrollment_billing_purpose"`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_invoice_enrollment_purpose" ON "invoices" ("enrollment_id", "billing_purpose") WHERE "enrollment_id" IS NOT NULL`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_invoice_membership_purpose" ON "invoices" ("student_membership_id", "billing_purpose") WHERE "student_membership_id" IS NOT NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_invoices_student_id" ON "invoices" ("student_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_invoices_student_membership_id" ON "invoices" ("student_membership_id")`,
    );
    await queryRunner.query(`
      ALTER TABLE "invoices"
      ADD CONSTRAINT "CHK_invoice_billing_subject" CHECK (
        ("enrollment_id" IS NOT NULL AND "student_membership_id" IS NULL)
        OR
        ("enrollment_id" IS NULL AND "student_membership_id" IS NOT NULL)
      )
    `);
    await queryRunner.query(`
      ALTER TABLE "invoices"
      ADD CONSTRAINT "FK_invoices_student"
      FOREIGN KEY ("student_id") REFERENCES "students"("id")
      ON DELETE RESTRICT ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "invoices"
      ADD CONSTRAINT "FK_invoices_student_membership"
      FOREIGN KEY ("student_membership_id") REFERENCES "student_memberships"("id")
      ON DELETE RESTRICT ON UPDATE NO ACTION
    `);

    // Generalize payments: membership payments are tied to an invoice and
    // leave enrollment_id null.
    await queryRunner.query(
      `ALTER TABLE "payments" ALTER COLUMN "enrollment_id" DROP NOT NULL`,
    );
    await queryRunner.query(`ALTER TABLE "payments" ADD "student_id" uuid`);
    await queryRunner.query(
      `CREATE INDEX "IDX_payments_student_id" ON "payments" ("student_id")`,
    );
    await queryRunner.query(`
      ALTER TABLE "payments"
      ADD CONSTRAINT "FK_payments_student"
      FOREIGN KEY ("student_id") REFERENCES "students"("id")
      ON DELETE RESTRICT ON UPDATE NO ACTION
    `);

    // Backfill the new student columns on existing billing records.
    await queryRunner.query(`
      UPDATE "invoices" i
      SET "student_id" = e."student_id"
      FROM "enrollments" e
      WHERE i."enrollment_id" = e."id"
        AND i."student_id" IS NULL
    `);
    await queryRunner.query(`
      UPDATE "payments" p
      SET "student_id" = e."student_id"
      FROM "enrollments" e
      WHERE p."enrollment_id" = e."id"
        AND p."student_id" IS NULL
    `);
    await queryRunner.query(`
      UPDATE "payments" p
      SET "student_id" = i."student_id"
      FROM "invoices" i
      WHERE p."invoice_id" = i."id"
        AND p."student_id" IS NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "payments" DROP CONSTRAINT "FK_payments_student"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_payments_student_id"`);
    await queryRunner.query(`ALTER TABLE "payments" DROP COLUMN "student_id"`);
    await queryRunner.query(
      `ALTER TABLE "payments" ALTER COLUMN "enrollment_id" SET NOT NULL`,
    );

    await queryRunner.query(
      `ALTER TABLE "invoices" DROP CONSTRAINT "FK_invoices_student_membership"`,
    );
    await queryRunner.query(
      `ALTER TABLE "invoices" DROP CONSTRAINT "FK_invoices_student"`,
    );
    await queryRunner.query(
      `ALTER TABLE "invoices" DROP CONSTRAINT "CHK_invoice_billing_subject"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_invoices_student_membership_id"`,
    );
    await queryRunner.query(`DROP INDEX "public"."IDX_invoices_student_id"`);
    await queryRunner.query(
      `DROP INDEX "public"."UQ_invoice_membership_purpose"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."UQ_invoice_enrollment_purpose"`,
    );
    await queryRunner.query(
      `ALTER TABLE "invoices" DROP COLUMN "student_membership_id"`,
    );
    await queryRunner.query(`ALTER TABLE "invoices" DROP COLUMN "student_id"`);
    await queryRunner.query(
      `ALTER TABLE "invoices" ALTER COLUMN "enrollment_id" SET NOT NULL`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_invoices_enrollment_billing_purpose" ON "invoices" ("enrollment_id", "billing_purpose")`,
    );

    await queryRunner.query(
      `DROP SEQUENCE IF EXISTS "membership_number_seq"`,
    );
    await queryRunner.query(
      `ALTER TABLE "membership_status_history" DROP CONSTRAINT "FK_membership_status_history_changed_by"`,
    );
    await queryRunner.query(
      `ALTER TABLE "membership_status_history" DROP CONSTRAINT "FK_membership_status_history_membership"`,
    );
    await queryRunner.query(
      `ALTER TABLE "student_memberships" DROP CONSTRAINT "FK_student_memberships_created_by"`,
    );
    await queryRunner.query(
      `ALTER TABLE "student_memberships" DROP CONSTRAINT "FK_student_memberships_plan"`,
    );
    await queryRunner.query(
      `ALTER TABLE "student_memberships" DROP CONSTRAINT "FK_student_memberships_student"`,
    );
    await queryRunner.query(
      `ALTER TABLE "membership_plan_benefits" DROP CONSTRAINT "FK_membership_plan_benefits_benefit"`,
    );
    await queryRunner.query(
      `ALTER TABLE "membership_plan_benefits" DROP CONSTRAINT "FK_membership_plan_benefits_plan"`,
    );

    await queryRunner.query(
      `DROP INDEX "public"."IDX_membership_status_history_membership_id"`,
    );
    await queryRunner.query(`DROP TABLE "membership_status_history"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_student_memberships_end_date"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_student_memberships_student_status"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."UQ_student_memberships_membership_number"`,
    );
    await queryRunner.query(`DROP TABLE "student_memberships"`);
    await queryRunner.query(
      `DROP INDEX "public"."UQ_membership_plan_benefits_plan_benefit"`,
    );
    await queryRunner.query(`DROP TABLE "membership_plan_benefits"`);
    await queryRunner.query(
      `DROP INDEX "public"."UQ_membership_benefits_code"`,
    );
    await queryRunner.query(`DROP TABLE "membership_benefits"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_membership_plans_active_public"`,
    );
    await queryRunner.query(`DROP INDEX "public"."UQ_membership_plans_name"`);
    await queryRunner.query(`DROP INDEX "public"."UQ_membership_plans_code"`);
    await queryRunner.query(`DROP TABLE "membership_plans"`);
    await queryRunner.query(
      `DROP TYPE "public"."student_memberships_status_enum"`,
    );
    await queryRunner.query(
      `DROP TYPE "public"."membership_duration_enum"`,
    );
  }
}
