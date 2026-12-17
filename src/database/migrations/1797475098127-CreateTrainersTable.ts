import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateTrainersTable1797475098127 implements MigrationInterface {
    name = 'CreateTrainersTable1797475098127'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "public"."trainers_gender_enum" AS ENUM('male', 'female', 'other', 'prefer_not_to_say')`);
        await queryRunner.query(`CREATE TYPE "public"."trainers_employment_type_enum" AS ENUM('full_time', 'part_time', 'contract')`);
        await queryRunner.query(`CREATE TYPE "public"."trainers_status_enum" AS ENUM('active', 'inactive', 'on_leave', 'suspended')`);
        await queryRunner.query(`CREATE TABLE "trainers" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "trainer_code" character varying(30) NOT NULL, "user_id" uuid, "first_name" character varying(100) NOT NULL, "last_name" character varying(100) NOT NULL, "gender" "public"."trainers_gender_enum", "date_of_birth" date, "email" character varying(255), "phone" character varying(30), "address" text, "qualification" character varying(200), "specialization" character varying(255), "experience_years" smallint NOT NULL DEFAULT '0', "bio" text, "employment_type" "public"."trainers_employment_type_enum" NOT NULL DEFAULT 'full_time', "hire_date" date, "status" "public"."trainers_status_enum" NOT NULL DEFAULT 'active', "notes" text, "created_by" uuid, "updated_by" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "REL_4dcc4888f0b9ac51441d771ad1" UNIQUE ("user_id"), CONSTRAINT "PK_198da56395c269936d351ab774b" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_trainers_name" ON "trainers"  ("first_name", "last_name") `);
        await queryRunner.query(`CREATE INDEX "IDX_trainers_status" ON "trainers"  ("status") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_trainers_user_id" ON "trainers"  ("user_id") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_trainers_trainer_code" ON "trainers"  ("trainer_code") `);
        await queryRunner.query(`ALTER TABLE "trainers" ADD CONSTRAINT "FK_trainers_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`CREATE SEQUENCE IF NOT EXISTS "trainer_code_seq" START WITH 1`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP SEQUENCE IF EXISTS "trainer_code_seq"`);
        await queryRunner.query(`ALTER TABLE "trainers" DROP CONSTRAINT "FK_trainers_user_id"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_trainers_trainer_code"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_trainers_user_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_trainers_status"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_trainers_name"`);
        await queryRunner.query(`DROP TABLE "trainers"`);
        await queryRunner.query(`DROP TYPE "public"."trainers_status_enum"`);
        await queryRunner.query(`DROP TYPE "public"."trainers_employment_type_enum"`);
        await queryRunner.query(`DROP TYPE "public"."trainers_gender_enum"`);
    }

}
