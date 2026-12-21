import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateCertificateTables1798000008000 implements MigrationInterface {
    name = 'CreateCertificateTables1798000008000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "public"."certificate_type_enum" AS ENUM('course', 'training', 'participation', 'achievement')`);
        await queryRunner.query(`CREATE TYPE "public"."certificate_status_enum" AS ENUM('issued', 'revoked', 'expired')`);

        await queryRunner.query(`CREATE SEQUENCE "public"."certificate_number_seq" START WITH 1 INCREMENT BY 1`);

        await queryRunner.query(`CREATE TABLE "certificate_templates" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "code" character varying(100) NOT NULL, "name" character varying(150) NOT NULL, "description" text, "certificate_type" "public"."certificate_type_enum" NOT NULL, "title" character varying(200) NOT NULL, "body_template" text, "layout_config" jsonb, "is_default" boolean NOT NULL DEFAULT false, "is_active" boolean NOT NULL DEFAULT true, "created_by" uuid, "updated_by" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_8e7f3a2c1b4d5e6f7a8b9c0d1e2f3a4b" PRIMARY KEY ("id"))`);

        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_certificate_templates_code" ON "certificate_templates" ("code") `);
        await queryRunner.query(`CREATE INDEX "IDX_certificate_templates_type" ON "certificate_templates" ("certificate_type") `);
        await queryRunner.query(`CREATE INDEX "IDX_certificate_templates_is_default" ON "certificate_templates" ("is_default") `);
        await queryRunner.query(`CREATE INDEX "IDX_certificate_templates_is_active" ON "certificate_templates" ("is_active") `);

        await queryRunner.query(`CREATE TABLE "certificates" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "certificate_number" character varying(50) NOT NULL, "verification_code" character varying(100) NOT NULL, "student_id" uuid NOT NULL, "enrollment_id" uuid, "course_id" uuid, "batch_id" uuid, "template_id" uuid NOT NULL, "certificate_type" "public"."certificate_type_enum" NOT NULL, "student_name_snapshot" character varying(200) NOT NULL, "course_title_snapshot" character varying(200) NOT NULL, "batch_code_snapshot" character varying(100), "completion_date" DATE NOT NULL, "issued_at" TIMESTAMP WITH TIME ZONE NOT NULL, "issued_by" uuid NOT NULL, "status" "public"."certificate_status_enum" NOT NULL DEFAULT 'issued', "pdf_url" text, "expires_at" TIMESTAMP WITH TIME ZONE, "revoked_at" TIMESTAMP WITH TIME ZONE, "revoked_by" uuid, "revocation_reason" text, "created_by" uuid, "updated_by" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_certificates" PRIMARY KEY ("id"))`);

        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_certificates_certificate_number" ON "certificates" ("certificate_number") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_certificates_verification_code" ON "certificates" ("verification_code") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_certificates_enrollment_id" ON "certificates" ("enrollment_id") WHERE "deleted_at" IS NULL`);
        await queryRunner.query(`CREATE INDEX "IDX_certificates_student_id" ON "certificates" ("student_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_certificates_course_id" ON "certificates" ("course_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_certificates_batch_id" ON "certificates" ("batch_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_certificates_enrollment_id" ON "certificates" ("enrollment_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_certificates_status" ON "certificates" ("status") `);
        await queryRunner.query(`CREATE INDEX "IDX_certificates_issued_at" ON "certificates" ("issued_at" DESC) `);
        await queryRunner.query(`CREATE INDEX "IDX_certificates_template_id" ON "certificates" ("template_id") `);

        await queryRunner.query(`CREATE TABLE "certificate_status_histories" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "certificate_id" uuid NOT NULL, "old_status" "public"."certificate_status_enum", "new_status" "public"."certificate_status_enum" NOT NULL, "reason" text, "changed_by" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_certificate_status_histories" PRIMARY KEY ("id"))`);

        await queryRunner.query(`CREATE INDEX "IDX_certificate_status_histories_certificate_id" ON "certificate_status_histories" ("certificate_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_certificate_status_histories_created_at" ON "certificate_status_histories" ("created_at") `);

        await queryRunner.query(`ALTER TABLE "certificate_templates" ADD CONSTRAINT "FK_certificate_templates_created_by" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "certificate_templates" ADD CONSTRAINT "FK_certificate_templates_updated_by" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);

        await queryRunner.query(`ALTER TABLE "certificates" ADD CONSTRAINT "FK_certificates_student_id" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "certificates" ADD CONSTRAINT "FK_certificates_enrollment_id" FOREIGN KEY ("enrollment_id") REFERENCES "enrollments"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "certificates" ADD CONSTRAINT "FK_certificates_course_id" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "certificates" ADD CONSTRAINT "FK_certificates_batch_id" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "certificates" ADD CONSTRAINT "FK_certificates_template_id" FOREIGN KEY ("template_id") REFERENCES "certificate_templates"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "certificates" ADD CONSTRAINT "FK_certificates_issued_by" FOREIGN KEY ("issued_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "certificates" ADD CONSTRAINT "FK_certificates_revoked_by" FOREIGN KEY ("revoked_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "certificates" ADD CONSTRAINT "FK_certificates_created_by" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "certificates" ADD CONSTRAINT "FK_certificates_updated_by" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);

        await queryRunner.query(`ALTER TABLE "certificate_status_histories" ADD CONSTRAINT "FK_certificate_status_histories_certificate_id" FOREIGN KEY ("certificate_id") REFERENCES "certificates"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "certificate_status_histories" ADD CONSTRAINT "FK_certificate_status_histories_changed_by" FOREIGN KEY ("changed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "certificate_status_histories" DROP CONSTRAINT "FK_certificate_status_histories_changed_by"`);
        await queryRunner.query(`ALTER TABLE "certificate_status_histories" DROP CONSTRAINT "FK_certificate_status_histories_certificate_id"`);
        await queryRunner.query(`ALTER TABLE "certificates" DROP CONSTRAINT "FK_certificates_updated_by"`);
        await queryRunner.query(`ALTER TABLE "certificates" DROP CONSTRAINT "FK_certificates_created_by"`);
        await queryRunner.query(`ALTER TABLE "certificates" DROP CONSTRAINT "FK_certificates_revoked_by"`);
        await queryRunner.query(`ALTER TABLE "certificates" DROP CONSTRAINT "FK_certificates_issued_by"`);
        await queryRunner.query(`ALTER TABLE "certificates" DROP CONSTRAINT "FK_certificates_template_id"`);
        await queryRunner.query(`ALTER TABLE "certificates" DROP CONSTRAINT "FK_certificates_batch_id"`);
        await queryRunner.query(`ALTER TABLE "certificates" DROP CONSTRAINT "FK_certificates_course_id"`);
        await queryRunner.query(`ALTER TABLE "certificates" DROP CONSTRAINT "FK_certificates_enrollment_id"`);
        await queryRunner.query(`ALTER TABLE "certificates" DROP CONSTRAINT "FK_certificates_student_id"`);
        await queryRunner.query(`ALTER TABLE "certificate_templates" DROP CONSTRAINT "FK_certificate_templates_updated_by"`);
        await queryRunner.query(`ALTER TABLE "certificate_templates" DROP CONSTRAINT "FK_certificate_templates_created_by"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_certificate_status_histories_created_at"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_certificate_status_histories_certificate_id"`);
        await queryRunner.query(`DROP TABLE "certificate_status_histories"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_certificates_template_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_certificates_issued_at"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_certificates_status"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_certificates_enrollment_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_certificates_batch_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_certificates_course_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_certificates_student_id"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_certificates_enrollment_id"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_certificates_verification_code"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_certificates_certificate_number"`);
        await queryRunner.query(`DROP TABLE "certificates"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_certificate_templates_is_active"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_certificate_templates_is_default"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_certificate_templates_type"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_certificate_templates_code"`);
        await queryRunner.query(`DROP TABLE "certificate_templates"`);
        await queryRunner.query(`DROP SEQUENCE "public"."certificate_number_seq"`);
        await queryRunner.query(`DROP TYPE "public"."certificate_status_enum"`);
        await queryRunner.query(`DROP TYPE "public"."certificate_type_enum"`);
    }

}
