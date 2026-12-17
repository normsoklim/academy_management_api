import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateStudentsTable1797474498224 implements MigrationInterface {
    name = 'CreateStudentsTable1797474498224'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "public"."students_gender_enum" AS ENUM('male', 'female', 'other', 'prefer_not_to_say')`);
        await queryRunner.query(`CREATE TYPE "public"."students_status_enum" AS ENUM('active', 'inactive', 'graduated', 'suspended')`);
        await queryRunner.query(`CREATE TABLE "students" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "student_code" character varying(30) NOT NULL, "user_id" uuid, "first_name" character varying(100) NOT NULL, "last_name" character varying(100) NOT NULL, "gender" "public"."students_gender_enum", "date_of_birth" date, "email" character varying(255), "phone" character varying(30), "address" text, "guardian_name" character varying(200), "guardian_phone" character varying(30), "guardian_relationship" character varying(50), "status" "public"."students_status_enum" NOT NULL DEFAULT 'active', "notes" text, "created_by" uuid, "updated_by" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "REL_fb3eff90b11bddf7285f9b4e28" UNIQUE ("user_id"), CONSTRAINT "PK_7d7f07271ad4ce999880713f05e" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_students_name" ON "students"  ("first_name", "last_name") `);
        await queryRunner.query(`CREATE INDEX "IDX_students_status" ON "students"  ("status") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_students_user_id" ON "students"  ("user_id") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_students_student_code" ON "students"  ("student_code") `);
        await queryRunner.query(`ALTER TABLE "students" ADD CONSTRAINT "FK_students_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`CREATE SEQUENCE IF NOT EXISTS "student_code_seq" START WITH 1`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP SEQUENCE IF EXISTS "student_code_seq"`);
        await queryRunner.query(`ALTER TABLE "students" DROP CONSTRAINT "FK_students_user_id"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_students_student_code"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_students_user_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_students_status"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_students_name"`);
        await queryRunner.query(`DROP TABLE "students"`);
        await queryRunner.query(`DROP TYPE "public"."students_status_enum"`);
        await queryRunner.query(`DROP TYPE "public"."students_gender_enum"`);
    }

}
