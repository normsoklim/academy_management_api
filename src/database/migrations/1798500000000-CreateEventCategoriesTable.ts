import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateEventCategoriesTable1798500000000 implements MigrationInterface {
    name = 'CreateEventCategoriesTable1798500000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "public"."event_categories_is_active_enum" AS ENUM('true', 'false')`);

        await queryRunner.query(`CREATE TABLE "event_categories" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "name" character varying(100) NOT NULL, "slug" character varying(120) NOT NULL, "description" text, "is_active" boolean NOT NULL DEFAULT true, "display_order" integer NOT NULL DEFAULT 0, "created_by" uuid, "updated_by" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_event_categories_id" PRIMARY KEY ("id"))`);

        await queryRunner.query(`CREATE INDEX "IDX_event_categories_active_order" ON "event_categories" ("is_active", "display_order") `);
        await queryRunner.query(`CREATE INDEX "UQ_event_categories_slug" ON "event_categories" ("slug") `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."UQ_event_categories_slug"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_event_categories_active_order"`);
        await queryRunner.query(`DROP TABLE "event_categories"`);
        await queryRunner.query(`DROP TYPE "public"."event_categories_is_active_enum"`);
    }
}
