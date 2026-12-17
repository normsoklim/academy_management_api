import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateCoursesTables1797476000000 implements MigrationInterface {
    name = 'CreateCoursesTables1797476000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "public"."courses_level_enum" AS ENUM('beginner', 'intermediate', 'advanced')`);
        await queryRunner.query(`CREATE TYPE "public"."courses_status_enum" AS ENUM('draft', 'published', 'archived')`);
        await queryRunner.query(`CREATE TABLE "course_categories" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(100) NOT NULL, "code" character varying(50) NOT NULL, "description" text, "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_course_categories_id" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "courses" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "course_code" character varying(30) NOT NULL, "category_id" uuid NOT NULL, "title" character varying(200) NOT NULL, "slug" character varying(220) NOT NULL, "short_description" character varying(500), "description" text, "learning_objectives" jsonb, "level" "public"."courses_level_enum" NOT NULL DEFAULT 'beginner', "duration_hours" smallint NOT NULL, "price" numeric(12,2) NOT NULL DEFAULT '0', "currency" character varying(3) NOT NULL DEFAULT 'USD', "thumbnail_url" text, "status" "public"."courses_status_enum" NOT NULL DEFAULT 'draft', "created_by" uuid, "updated_by" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_courses_id" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_course_categories_code" ON "course_categories"  ("code") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_course_categories_name" ON "course_categories"  ("name") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_courses_course_code" ON "courses"  ("course_code") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_courses_slug" ON "courses"  ("slug") `);
        await queryRunner.query(`CREATE INDEX "IDX_courses_category_id" ON "courses"  ("category_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_courses_status" ON "courses"  ("status") `);
        await queryRunner.query(`CREATE INDEX "IDX_courses_level" ON "courses"  ("level") `);
        await queryRunner.query(`ALTER TABLE "courses" ADD CONSTRAINT "FK_courses_category_id" FOREIGN KEY ("category_id") REFERENCES "course_categories"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`CREATE SEQUENCE IF NOT EXISTS "course_code_seq" START WITH 1`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP SEQUENCE IF EXISTS "course_code_seq"`);
        await queryRunner.query(`ALTER TABLE "courses" DROP CONSTRAINT "FK_courses_category_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_courses_level"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_courses_status"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_courses_category_id"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_courses_slug"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_courses_course_code"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_course_categories_name"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_course_categories_code"`);
        await queryRunner.query(`DROP TABLE "courses"`);
        await queryRunner.query(`DROP TABLE "course_categories"`);
        await queryRunner.query(`DROP TYPE "public"."courses_status_enum"`);
        await queryRunner.query(`DROP TYPE "public"."courses_level_enum"`);
    }

}
