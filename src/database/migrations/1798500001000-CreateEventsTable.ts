import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateEventsTable1798500001000 implements MigrationInterface {
    name = 'CreateEventsTable1798500001000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "public"."events_event_type_enum" AS ENUM('ONSITE', 'ONLINE', 'HYBRID')`);
        await queryRunner.query(`CREATE TYPE "public"."events_visibility_enum" AS ENUM('PUBLIC', 'STUDENTS', 'TRAINERS', 'STAFF', 'INVITE_ONLY')`);
        await queryRunner.query(`CREATE TYPE "public"."events_status_enum" AS ENUM('DRAFT', 'PUBLISHED', 'CANCELLED', 'COMPLETED')`);

        await queryRunner.query(`CREATE TABLE "events" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "category_id" uuid NOT NULL, "title" character varying(200) NOT NULL, "slug" character varying(220) NOT NULL, "short_description" character varying(500), "description" text, "cover_image_key" text, "event_type" "public"."events_event_type_enum" NOT NULL, "visibility" "public"."events_visibility_enum" NOT NULL, "status" "public"."events_status_enum" NOT NULL DEFAULT 'DRAFT', "approval_required" boolean NOT NULL DEFAULT false, "capacity" integer, "registration_start_at" TIMESTAMP WITH TIME ZONE, "registration_end_at" TIMESTAMP WITH TIME ZONE, "event_start_at" TIMESTAMP WITH TIME ZONE NOT NULL, "event_end_at" TIMESTAMP WITH TIME ZONE NOT NULL, "venue_name" character varying(200), "venue_address" text, "meeting_url" text, "organizer_id" uuid, "created_by" uuid NOT NULL, "updated_by" uuid, "published_at" TIMESTAMP WITH TIME ZONE, "cancelled_at" TIMESTAMP WITH TIME ZONE, "cancellation_reason" text, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_events_id" PRIMARY KEY ("id"))`);

        await queryRunner.query(`CREATE INDEX "IDX_events_category_status" ON "events" ("category_id", "status") `);
        await queryRunner.query(`CREATE INDEX "IDX_events_status_start" ON "events" ("status", "event_start_at") `);
        await queryRunner.query(`CREATE INDEX "IDX_events_visibility_status" ON "events" ("visibility", "status") `);
        await queryRunner.query(`CREATE INDEX "IDX_events_registration_period" ON "events" ("registration_start_at", "registration_end_at") `);
        await queryRunner.query(`CREATE INDEX "UQ_events_slug" ON "events" ("slug") `);

        await queryRunner.query(`ALTER TABLE "events" ADD CONSTRAINT "FK_events_category_id" FOREIGN KEY ("category_id") REFERENCES "event_categories"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "events" ADD CONSTRAINT "FK_events_organizer_id" FOREIGN KEY ("organizer_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);

        await queryRunner.query(`ALTER TABLE "events" ADD CONSTRAINT "chk_events_capacity" CHECK ("capacity" IS NULL OR "capacity" > 0)`);
        await queryRunner.query(`ALTER TABLE "events" ADD CONSTRAINT "chk_events_event_dates" CHECK ("event_end_at" > "event_start_at")`);
        await queryRunner.query(`ALTER TABLE "events" ADD CONSTRAINT "chk_events_registration_dates" CHECK ("registration_start_at" IS NULL OR "registration_end_at" IS NULL OR "registration_end_at" > "registration_start_at")`);
        await queryRunner.query(`ALTER TABLE "events" ADD CONSTRAINT "chk_events_registration_window" CHECK (("registration_start_at" IS NULL AND "registration_end_at" IS NULL) OR ("registration_start_at" IS NOT NULL AND "registration_end_at" IS NOT NULL))`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "events" DROP CONSTRAINT "chk_events_registration_window"`);
        await queryRunner.query(`ALTER TABLE "events" DROP CONSTRAINT "chk_events_registration_dates"`);
        await queryRunner.query(`ALTER TABLE "events" DROP CONSTRAINT "chk_events_event_dates"`);
        await queryRunner.query(`ALTER TABLE "events" DROP CONSTRAINT "chk_events_capacity"`);
        await queryRunner.query(`ALTER TABLE "events" DROP CONSTRAINT "FK_events_organizer_id"`);
        await queryRunner.query(`ALTER TABLE "events" DROP CONSTRAINT "FK_events_category_id"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_events_slug"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_events_registration_period"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_events_visibility_status"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_events_status_start"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_events_category_status"`);
        await queryRunner.query(`DROP TABLE "events"`);
        await queryRunner.query(`DROP TYPE "public"."events_status_enum"`);
        await queryRunner.query(`DROP TYPE "public"."events_visibility_enum"`);
        await queryRunner.query(`DROP TYPE "public"."events_event_type_enum"`);
    }
}
