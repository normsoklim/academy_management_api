import { MigrationInterface, QueryRunner } from "typeorm";

export class CreatePaymentTables1797490778372 implements MigrationInterface {
    name = 'CreatePaymentTables1797490778372'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "public"."payments_status_enum" AS ENUM('pending', 'processing', 'succeeded', 'failed', 'cancelled')`);
        await queryRunner.query(`CREATE TABLE "payment_status_history" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "payment_id" uuid NOT NULL, "old_status" "public"."payments_status_enum", "new_status" "public"."payments_status_enum" NOT NULL, "changed_by" uuid, "reason" text, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_d128a1857cf1b233d05f823d05e" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_payment_status_history_payment_id" ON "payment_status_history"  ("payment_id") `);
        await queryRunner.query(`CREATE TYPE "public"."payment_refunds_status_enum" AS ENUM('pending', 'approved', 'processing', 'succeeded', 'rejected', 'failed')`);
        await queryRunner.query(`CREATE TABLE "payment_refunds" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "refund_number" character varying(50) NOT NULL, "payment_id" uuid NOT NULL, "amount" numeric(12,2) NOT NULL, "reason" text NOT NULL, "status" "public"."payment_refunds_status_enum" NOT NULL DEFAULT 'pending', "transaction_reference" character varying(150), "requested_by" uuid NOT NULL, "approved_by" uuid, "processed_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_c33fe9426d69e3d60080c7d2f06" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_payment_refunds_status" ON "payment_refunds"  ("status") `);
        await queryRunner.query(`CREATE INDEX "IDX_payment_refunds_payment_id" ON "payment_refunds"  ("payment_id") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_payment_refunds_refund_number" ON "payment_refunds"  ("refund_number") `);
        await queryRunner.query(`CREATE TYPE "public"."payments_method_enum" AS ENUM('cash', 'bank_transfer', 'khqr', 'card', 'other')`);
        await queryRunner.query(`CREATE TABLE "payments" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "payment_number" character varying(50) NOT NULL, "receipt_number" character varying(50), "enrollment_id" uuid NOT NULL, "amount" numeric(12,2) NOT NULL, "currency" character varying(3) NOT NULL, "method" "public"."payments_method_enum" NOT NULL, "status" "public"."payments_status_enum" NOT NULL DEFAULT 'pending', "transaction_reference" character varying(150), "proof_url" text, "notes" text, "idempotency_key" character varying(100), "received_at" TIMESTAMP WITH TIME ZONE, "verified_at" TIMESTAMP WITH TIME ZONE, "verified_by" uuid, "created_by" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_197ab7af18c93fbb0c9b28b4a59" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_payments_created_at" ON "payments"  ("created_at") `);
        await queryRunner.query(`CREATE INDEX "IDX_payments_status" ON "payments"  ("status") `);
        await queryRunner.query(`CREATE INDEX "IDX_payments_enrollment_id" ON "payments"  ("enrollment_id") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_payments_receipt_number" ON "payments"  ("receipt_number") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_payments_payment_number" ON "payments"  ("payment_number") `);
        await queryRunner.query(`CREATE TABLE "payment_refund_status_history" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "refund_id" uuid NOT NULL, "old_status" "public"."payment_refunds_status_enum", "new_status" "public"."payment_refunds_status_enum" NOT NULL, "changed_by" uuid, "reason" text, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_fc54555c3a225024ccf84866d6e" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_refund_status_history_refund_id" ON "payment_refund_status_history"  ("refund_id") `);
        await queryRunner.query(`ALTER TABLE "payment_status_history" ADD CONSTRAINT "FK_7a2805ddf30cff41bb7e596401c" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "payment_status_history" ADD CONSTRAINT "FK_df66c3db26e609f1d2983ce1d93" FOREIGN KEY ("changed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "payment_refunds" ADD CONSTRAINT "FK_a10d6c1918989353b79932a2bad" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "payment_refunds" ADD CONSTRAINT "FK_e184690de4610678cd029723b6c" FOREIGN KEY ("requested_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "payment_refunds" ADD CONSTRAINT "FK_cdb747723751083c9d460ffe6f3" FOREIGN KEY ("approved_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "payments" ADD CONSTRAINT "FK_1a390dc6ab65942f1ab577b7b65" FOREIGN KEY ("enrollment_id") REFERENCES "enrollments"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "payments" ADD CONSTRAINT "FK_fc2beb4403c1d6267b003e0889c" FOREIGN KEY ("verified_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "payments" ADD CONSTRAINT "FK_2b505576ec68c4d47782a51a832" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "payment_refund_status_history" ADD CONSTRAINT "FK_2fc3eaff44493aa5f7b82c6de4e" FOREIGN KEY ("refund_id") REFERENCES "payment_refunds"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "payment_refund_status_history" ADD CONSTRAINT "FK_27b5dea3497e5850560aa5f2bf0" FOREIGN KEY ("changed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);

        // Sequences used by the payment/refund number generators.
        await queryRunner.query(`
          CREATE SEQUENCE payment_number_seq START WITH 1;
        `);
        await queryRunner.query(`
          CREATE SEQUENCE receipt_number_seq START WITH 1;
        `);
        await queryRunner.query(`
          CREATE SEQUENCE refund_number_seq START WITH 1;
        `);

        // Prevent duplicate idempotency keys and duplicate provider/bank
        // transaction references per payment method.
        await queryRunner.query(`
          CREATE UNIQUE INDEX "UQ_payments_idempotency_key"
          ON "payments" ("idempotency_key")
          WHERE "idempotency_key" IS NOT NULL;
        `);
        await queryRunner.query(`
          CREATE UNIQUE INDEX "UQ_payments_method_reference"
          ON "payments" ("method", "transaction_reference")
          WHERE "transaction_reference" IS NOT NULL;
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "payment_refund_status_history" DROP CONSTRAINT "FK_27b5dea3497e5850560aa5f2bf0"`);
        await queryRunner.query(`ALTER TABLE "payment_refund_status_history" DROP CONSTRAINT "FK_2fc3eaff44493aa5f7b82c6de4e"`);
        await queryRunner.query(`ALTER TABLE "payments" DROP CONSTRAINT "FK_2b505576ec68c4d47782a51a832"`);
        await queryRunner.query(`ALTER TABLE "payments" DROP CONSTRAINT "FK_fc2beb4403c1d6267b003e0889c"`);
        await queryRunner.query(`ALTER TABLE "payments" DROP CONSTRAINT "FK_1a390dc6ab65942f1ab577b7b65"`);
        await queryRunner.query(`ALTER TABLE "payment_refunds" DROP CONSTRAINT "FK_cdb747723751083c9d460ffe6f3"`);
        await queryRunner.query(`ALTER TABLE "payment_refunds" DROP CONSTRAINT "FK_e184690de4610678cd029723b6c"`);
        await queryRunner.query(`ALTER TABLE "payment_refunds" DROP CONSTRAINT "FK_a10d6c1918989353b79932a2bad"`);
        await queryRunner.query(`ALTER TABLE "payment_status_history" DROP CONSTRAINT "FK_df66c3db26e609f1d2983ce1d93"`);
        await queryRunner.query(`ALTER TABLE "payment_status_history" DROP CONSTRAINT "FK_7a2805ddf30cff41bb7e596401c"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_refund_status_history_refund_id"`);
        await queryRunner.query(`DROP TABLE "payment_refund_status_history"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_payments_payment_number"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_payments_receipt_number"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_payments_enrollment_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_payments_status"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_payments_created_at"`);
        await queryRunner.query(`DROP TABLE "payments"`);
        await queryRunner.query(`DROP TYPE "public"."payments_method_enum"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_payment_refunds_refund_number"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_payment_refunds_payment_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_payment_refunds_status"`);
        await queryRunner.query(`DROP TABLE "payment_refunds"`);
        await queryRunner.query(`DROP TYPE "public"."payment_refunds_status_enum"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_payment_status_history_payment_id"`);
        await queryRunner.query(`DROP TABLE "payment_status_history"`);
        await queryRunner.query(`DROP TYPE "public"."payments_status_enum"`);

        // Drop the partial unique indexes and sequences created in up().
        await queryRunner.query(`
          DROP INDEX IF EXISTS "UQ_payments_method_reference";
        `);
        await queryRunner.query(`
          DROP INDEX IF EXISTS "UQ_payments_idempotency_key";
        `);
        await queryRunner.query(`
          DROP SEQUENCE IF EXISTS refund_number_seq;
        `);
        await queryRunner.query(`
          DROP SEQUENCE IF EXISTS receipt_number_seq;
        `);
        await queryRunner.query(`
          DROP SEQUENCE IF EXISTS payment_number_seq;
        `);

    }

}
