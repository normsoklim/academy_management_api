import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateEventAnnouncementsTable1798500006000 implements MigrationInterface {
    name = 'CreateEventAnnouncementsTable1798500006000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "public"."event_announcements_status_enum" AS ENUM('DRAFT', 'PUBLISHED', 'ARCHIVED')`);
        await queryRunner.query(`CREATE TYPE "public"."event_announcements_audience_enum" AS ENUM('ALL_REGISTERED', 'APPROVED', 'WAITLISTED', 'INVITED')`);

        await queryRunner.query(`CREATE TABLE "event_announcements" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "event_id" uuid NOT NULL, "title" character varying(200) NOT NULL, "message" text NOT NULL, "audience" "public"."event_announcements_audience_enum" NOT NULL, "status" "public"."event_announcements_status_enum" NOT NULL DEFAULT 'DRAFT', "published_by" uuid, "published_at" TIMESTAMP WITH TIME ZONE, "created_by" uuid NOT NULL, "updated_by" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_event_announcements_id" PRIMARY KEY ("id"))`);

        await queryRunner.query(`CREATE INDEX "IDX_event_announcements_event_status" ON "event_announcements" ("event_id", "status", "published_at" DESC) `);

        await queryRunner.query(`ALTER TABLE "event_announcements" ADD CONSTRAINT "FK_event_announcements_event_id" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "event_announcements" DROP CONSTRAINT "FK_event_announcements_event_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_event_announcements_event_status"`);
        await queryRunner.query(`DROP TABLE "event_announcements"`);
        await queryRunner.query(`DROP TYPE "public"."event_announcements_audience_enum"`);
        await queryRunner.query(`DROP TYPE "public"."event_announcements_status_enum"`);
    }
}
