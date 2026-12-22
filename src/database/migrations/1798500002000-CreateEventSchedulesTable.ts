import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateEventSchedulesTable1798500002000 implements MigrationInterface {
    name = 'CreateEventSchedulesTable1798500002000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "event_schedules" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "event_id" uuid NOT NULL, "title" character varying(200) NOT NULL, "description" text, "start_at" TIMESTAMP WITH TIME ZONE NOT NULL, "end_at" TIMESTAMP WITH TIME ZONE NOT NULL, "venue_name" character varying(200), "venue_address" text, "meeting_url" text, "display_order" integer NOT NULL DEFAULT 0, "created_by" uuid, "updated_by" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_event_schedules_id" PRIMARY KEY ("id"))`);

        await queryRunner.query(`CREATE INDEX "IDX_event_schedules_event_start" ON "event_schedules" ("event_id", "start_at") `);

        await queryRunner.query(`ALTER TABLE "event_schedules" ADD CONSTRAINT "FK_event_schedules_event_id" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "event_schedules" ADD CONSTRAINT "chk_event_schedules_dates" CHECK ("end_at" > "start_at")`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "event_schedules" DROP CONSTRAINT "chk_event_schedules_dates"`);
        await queryRunner.query(`ALTER TABLE "event_schedules" DROP CONSTRAINT "FK_event_schedules_event_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_event_schedules_event_start"`);
        await queryRunner.query(`DROP TABLE "event_schedules"`);
    }
}
