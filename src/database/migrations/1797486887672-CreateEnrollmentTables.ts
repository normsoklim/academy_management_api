import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateEnrollmentTables1797486887672 implements MigrationInterface {
    name = 'CreateEnrollmentTables1797486887672'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "public"."enrollments_status_enum" AS ENUM('pending', 'confirmed', 'active', 'completed', 'cancelled')`);
        await queryRunner.query(`CREATE TABLE "enrollment_status_history" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "enrollment_id" uuid NOT NULL, "old_status" "public"."enrollments_status_enum", "new_status" "public"."enrollments_status_enum" NOT NULL, "changed_by" uuid, "reason" text, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_b1f4b86043d5419bce5e1ccf8d4" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_enrollment_status_history_enrollment_id" ON "enrollment_status_history"  ("enrollment_id") `);
        await queryRunner.query(`CREATE TABLE "enrollments" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "enrollment_number" character varying(50) NOT NULL, "student_id" uuid NOT NULL, "batch_id" uuid NOT NULL, "status" "public"."enrollments_status_enum" NOT NULL DEFAULT 'pending', "base_price" numeric(12,2) NOT NULL, "discount_amount" numeric(12,2) NOT NULL DEFAULT '0.00', "final_price" numeric(12,2) NOT NULL, "currency" character varying(3) NOT NULL, "enrolled_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "confirmed_at" TIMESTAMP WITH TIME ZONE, "cancelled_at" TIMESTAMP WITH TIME ZONE, "notes" text, "created_by" uuid, "updated_by" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_7c0f752f9fb68bf6ed7367ab00f" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_enrollments_status" ON "enrollments"  ("status") `);
        await queryRunner.query(`CREATE INDEX "IDX_enrollments_batch_id" ON "enrollments"  ("batch_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_enrollments_student_id" ON "enrollments"  ("student_id") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_enrollments_enrollment_number" ON "enrollments"  ("enrollment_number") `);
        await queryRunner.query(`ALTER TABLE "enrollment_status_history" ADD CONSTRAINT "FK_5d4b306ec0de7bc476cf7f082dd" FOREIGN KEY ("enrollment_id") REFERENCES "enrollments"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "enrollment_status_history" ADD CONSTRAINT "FK_0ace591e9c9e00d00e9168d0249" FOREIGN KEY ("changed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "enrollments" ADD CONSTRAINT "FK_307813fe255896d6ebf3e6cd55c" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "enrollments" ADD CONSTRAINT "FK_314e747891d5555efc344bd2887" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "enrollments" ADD CONSTRAINT "FK_41d054a49a345ce01b36f0ebad4" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "enrollments" ADD CONSTRAINT "FK_71262c54ab386abebd0be83bc39" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`CREATE SEQUENCE enrollment_number_seq START WITH 1`);
        await queryRunner.query(`
          CREATE UNIQUE INDEX "UQ_enrollments_active_student_batch"
          ON "enrollments" ("student_id", "batch_id")
          WHERE "status" IN ('pending', 'confirmed', 'active')
            AND "deleted_at" IS NULL;
        `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX IF EXISTS "public"."UQ_enrollments_active_student_batch"`);
        await queryRunner.query(`DROP SEQUENCE IF EXISTS "public"."enrollment_number_seq"`);
        await queryRunner.query(`ALTER TABLE "enrollments" DROP CONSTRAINT "FK_71262c54ab386abebd0be83bc39"`);
        await queryRunner.query(`ALTER TABLE "enrollments" DROP CONSTRAINT "FK_41d054a49a345ce01b36f0ebad4"`);
        await queryRunner.query(`ALTER TABLE "enrollments" DROP CONSTRAINT "FK_314e747891d5555efc344bd2887"`);
        await queryRunner.query(`ALTER TABLE "enrollments" DROP CONSTRAINT "FK_307813fe255896d6ebf3e6cd55c"`);
        await queryRunner.query(`ALTER TABLE "enrollment_status_history" DROP CONSTRAINT "FK_0ace591e9c9e00d00e9168d0249"`);
        await queryRunner.query(`ALTER TABLE "enrollment_status_history" DROP CONSTRAINT "FK_5d4b306ec0de7bc476cf7f082dd"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_enrollments_enrollment_number"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_enrollments_student_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_enrollments_batch_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_enrollments_status"`);
        await queryRunner.query(`DROP TABLE "enrollments"`);
        await queryRunner.query(`DROP TYPE "public"."enrollments_status_enum"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_enrollment_status_history_enrollment_id"`);
        await queryRunner.query(`DROP TABLE "enrollment_status_history"`);
        await queryRunner.query(`DROP TYPE "public"."enrollments_status_enum"`);
    }

}
