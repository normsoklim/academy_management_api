import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateSubscriptionTables1797700000000
  implements MigrationInterface
{
  name = 'CreateSubscriptionTables1797700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."billing_interval_enum" AS ENUM('weekly', 'monthly', 'quarterly', 'yearly')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."subscription_status_enum" AS ENUM('pending_payment', 'active', 'past_due', 'paused', 'cancelled', 'expired')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."billing_cycle_status_enum" AS ENUM('pending', 'invoiced', 'paid', 'failed', 'skipped')`,
    );

    await queryRunner.query(`
      CREATE TABLE "subscription_plans" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "code" character varying(50) NOT NULL,
        "name" character varying(150) NOT NULL,
        "description" text,
        "billing_interval" "public"."billing_interval_enum" NOT NULL,
        "interval_count" integer NOT NULL DEFAULT 1,
        "price" numeric(12,2) NOT NULL,
        "currency" character varying(3) NOT NULL DEFAULT 'USD',
        "trial_days" integer NOT NULL DEFAULT 0,
        "is_active" boolean NOT NULL DEFAULT true,
        "is_public" boolean NOT NULL DEFAULT true,
        "sort_order" integer NOT NULL DEFAULT 0,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_subscription_plans" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_subscription_plans_code" ON "subscription_plans" ("code")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_subscription_plans_active_public" ON "subscription_plans" ("is_active", "is_public")`,
    );

    await queryRunner.query(`
      CREATE TABLE "subscription_plan_features" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "plan_id" uuid NOT NULL,
        "code" character varying(50) NOT NULL,
        "name" character varying(255) NOT NULL,
        "description" text,
        "is_enabled" boolean NOT NULL DEFAULT true,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_subscription_plan_features" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_subscription_plan_features_plan_code" ON "subscription_plan_features" ("plan_id", "code")`,
    );

    await queryRunner.query(`
      CREATE TABLE "subscriptions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "subscription_number" character varying(50) NOT NULL,
        "student_id" uuid NOT NULL,
        "plan_id" uuid NOT NULL,
        "status" "public"."subscription_status_enum" NOT NULL DEFAULT 'pending_payment',
        "plan_name" character varying(150) NOT NULL,
        "billing_interval" "public"."billing_interval_enum" NOT NULL,
        "interval_count" integer NOT NULL DEFAULT 1,
        "price" numeric(12,2) NOT NULL,
        "currency" character varying(3) NOT NULL,
        "trial_ends_at" TIMESTAMP WITH TIME ZONE,
        "current_period_start" TIMESTAMP WITH TIME ZONE,
        "current_period_end" TIMESTAMP WITH TIME ZONE,
        "next_billing_at" TIMESTAMP WITH TIME ZONE,
        "cancel_at_period_end" boolean NOT NULL DEFAULT false,
        "cancelled_at" TIMESTAMP WITH TIME ZONE,
        "cancellation_reason" text,
        "created_by" uuid,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_subscriptions" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_subscriptions_subscription_number" ON "subscriptions" ("subscription_number")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_subscriptions_student_status" ON "subscriptions" ("student_id", "status")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_subscriptions_next_billing" ON "subscriptions" ("next_billing_at") WHERE "status" = 'active'`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_subscriptions_student_plan" ON "subscriptions" ("student_id", "plan_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE "subscription_billing_cycles" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "subscription_id" uuid NOT NULL,
        "invoice_id" uuid,
        "period_start" TIMESTAMP WITH TIME ZONE NOT NULL,
        "period_end" TIMESTAMP WITH TIME ZONE NOT NULL,
        "amount" numeric(12,2) NOT NULL,
        "currency" character varying(3) NOT NULL,
        "status" "public"."billing_cycle_status_enum" NOT NULL DEFAULT 'pending',
        "attempt_count" integer NOT NULL DEFAULT 0,
        "last_attempt_at" TIMESTAMP WITH TIME ZONE,
        "paid_at" TIMESTAMP WITH TIME ZONE,
        "failure_reason" text,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_subscription_billing_cycles" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_subscription_billing_period" CHECK ("period_end" > "period_start")
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_subscription_billing_cycles_period" ON "subscription_billing_cycles" ("subscription_id", "period_start", "period_end")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_subscription_billing_cycles_invoice" ON "subscription_billing_cycles" ("invoice_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_billing_cycles_status" ON "subscription_billing_cycles" ("status")`,
    );

    await queryRunner.query(`
      CREATE TABLE "subscription_status_history" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "subscription_id" uuid NOT NULL,
        "old_status" "public"."subscription_status_enum",
        "new_status" "public"."subscription_status_enum" NOT NULL,
        "changed_by" uuid,
        "reason" text,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_subscription_status_history" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_subscription_status_history_subscription_id" ON "subscription_status_history" ("subscription_id")`,
    );

    await queryRunner.query(
      `CREATE SEQUENCE "subscription_number_seq" START WITH 1`,
    );

    await queryRunner.query(`
      ALTER TABLE "subscription_plan_features"
      ADD CONSTRAINT "FK_subscription_plan_features_plan"
      FOREIGN KEY ("plan_id") REFERENCES "subscription_plans"("id")
      ON DELETE CASCADE ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "subscriptions"
      ADD CONSTRAINT "FK_subscriptions_student"
      FOREIGN KEY ("student_id") REFERENCES "students"("id")
      ON DELETE RESTRICT ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "subscriptions"
      ADD CONSTRAINT "FK_subscriptions_plan"
      FOREIGN KEY ("plan_id") REFERENCES "subscription_plans"("id")
      ON DELETE RESTRICT ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "subscriptions"
      ADD CONSTRAINT "FK_subscriptions_created_by"
      FOREIGN KEY ("created_by") REFERENCES "users"("id")
      ON DELETE SET NULL ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "subscription_billing_cycles"
      ADD CONSTRAINT "FK_subscription_billing_cycles_subscription"
      FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id")
      ON DELETE RESTRICT ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "subscription_billing_cycles"
      ADD CONSTRAINT "FK_subscription_billing_cycles_invoice"
      FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id")
      ON DELETE RESTRICT ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "subscription_status_history"
      ADD CONSTRAINT "FK_subscription_status_history_subscription"
      FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id")
      ON DELETE RESTRICT ON UPDATE NO ACTION
    `);
    await queryRunner.query(`
      ALTER TABLE "subscription_status_history"
      ADD CONSTRAINT "FK_subscription_status_history_changed_by"
      FOREIGN KEY ("changed_by") REFERENCES "users"("id")
      ON DELETE SET NULL ON UPDATE NO ACTION
    `);

    // Generalize invoices so a bill can belong to an enrollment, a student
    // membership, or a subscription — exactly one and never more than one.
    await queryRunner.query(`ALTER TABLE "invoices" ADD "subscription_id" uuid`);
    await queryRunner.query(
      `ALTER TABLE "invoices" ADD "billing_period_start" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `ALTER TABLE "invoices" ADD "billing_period_end" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_invoices_subscription_id" ON "invoices" ("subscription_id")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_invoice_subscription_period" ON "invoices" ("subscription_id", "billing_period_start", "billing_period_end") WHERE "subscription_id" IS NOT NULL`,
    );
    await queryRunner.query(`
      ALTER TABLE "invoices"
      ADD CONSTRAINT "FK_invoices_subscription"
      FOREIGN KEY ("subscription_id") REFERENCES "subscriptions"("id")
      ON DELETE RESTRICT ON UPDATE NO ACTION
    `);
    await queryRunner.query(
      `ALTER TABLE "invoices" DROP CONSTRAINT "CHK_invoice_billing_subject"`,
    );
    await queryRunner.query(`
      ALTER TABLE "invoices"
      ADD CONSTRAINT "CHK_invoice_billing_subject" CHECK (
        ("enrollment_id" IS NOT NULL AND "student_membership_id" IS NULL AND "subscription_id" IS NULL)
        OR
        ("enrollment_id" IS NULL AND "student_membership_id" IS NOT NULL AND "subscription_id" IS NULL)
        OR
        ("enrollment_id" IS NULL AND "student_membership_id" IS NULL AND "subscription_id" IS NOT NULL)
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "invoices" DROP CONSTRAINT "CHK_invoice_billing_subject"`,
    );
    await queryRunner.query(`
      ALTER TABLE "invoices"
      ADD CONSTRAINT "CHK_invoice_billing_subject" CHECK (
        ("enrollment_id" IS NOT NULL AND "student_membership_id" IS NULL)
        OR
        ("enrollment_id" IS NULL AND "student_membership_id" IS NOT NULL)
      )
    `);
    await queryRunner.query(
      `ALTER TABLE "invoices" DROP CONSTRAINT "FK_invoices_subscription"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."UQ_invoice_subscription_period"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_invoices_subscription_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "invoices" DROP COLUMN "billing_period_end"`,
    );
    await queryRunner.query(
      `ALTER TABLE "invoices" DROP COLUMN "billing_period_start"`,
    );
    await queryRunner.query(
      `ALTER TABLE "invoices" DROP COLUMN "subscription_id"`,
    );

    await queryRunner.query(
      `DROP SEQUENCE IF EXISTS "subscription_number_seq"`,
    );
    await queryRunner.query(
      `ALTER TABLE "subscription_status_history" DROP CONSTRAINT "FK_subscription_status_history_changed_by"`,
    );
    await queryRunner.query(
      `ALTER TABLE "subscription_status_history" DROP CONSTRAINT "FK_subscription_status_history_subscription"`,
    );
    await queryRunner.query(
      `ALTER TABLE "subscription_billing_cycles" DROP CONSTRAINT "FK_subscription_billing_cycles_invoice"`,
    );
    await queryRunner.query(
      `ALTER TABLE "subscription_billing_cycles" DROP CONSTRAINT "FK_subscription_billing_cycles_subscription"`,
    );
    await queryRunner.query(
      `ALTER TABLE "subscriptions" DROP CONSTRAINT "FK_subscriptions_created_by"`,
    );
    await queryRunner.query(
      `ALTER TABLE "subscriptions" DROP CONSTRAINT "FK_subscriptions_plan"`,
    );
    await queryRunner.query(
      `ALTER TABLE "subscriptions" DROP CONSTRAINT "FK_subscriptions_student"`,
    );
    await queryRunner.query(
      `ALTER TABLE "subscription_plan_features" DROP CONSTRAINT "FK_subscription_plan_features_plan"`,
    );

    await queryRunner.query(
      `DROP INDEX "public"."IDX_subscription_status_history_subscription_id"`,
    );
    await queryRunner.query(`DROP TABLE "subscription_status_history"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_billing_cycles_status"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."UQ_subscription_billing_cycles_invoice"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."UQ_subscription_billing_cycles_period"`,
    );
    await queryRunner.query(`DROP TABLE "subscription_billing_cycles"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_subscriptions_student_plan"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_subscriptions_next_billing"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_subscriptions_student_status"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."UQ_subscriptions_subscription_number"`,
    );
    await queryRunner.query(`DROP TABLE "subscriptions"`);
    await queryRunner.query(
      `DROP INDEX "public"."UQ_subscription_plan_features_plan_code"`,
    );
    await queryRunner.query(`DROP TABLE "subscription_plan_features"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_subscription_plans_active_public"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."UQ_subscription_plans_code"`,
    );
    await queryRunner.query(`DROP TABLE "subscription_plans"`);
    await queryRunner.query(
      `DROP TYPE "public"."billing_cycle_status_enum"`,
    );
    await queryRunner.query(
      `DROP TYPE "public"."subscription_status_enum"`,
    );
    await queryRunner.query(
      `DROP TYPE "public"."billing_interval_enum"`,
    );
  }
}
