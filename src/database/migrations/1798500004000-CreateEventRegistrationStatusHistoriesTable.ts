import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateEventRegistrationStatusHistoriesTable1798500004000 implements MigrationInterface {
    name = 'CreateEventRegistrationStatusHistoriesTable1798500004000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "event_registration_status_histories" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "registration_id" uuid NOT NULL, "previous_status" character varying(30), "new_status" character varying(30) NOT NULL, "changed_by" uuid, "reason" text, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_event_registration_status_histories_id" PRIMARY KEY ("id"))`);

        await queryRunner.query(`CREATE INDEX "IDX_event_registration_history" ON "event_registration_status_histories" ("registration_id", "created_at" DESC) `);

        await queryRunner.query(`ALTER TABLE "event_registration_status_histories" ADD CONSTRAINT "FK_event_registration_status_histories_registration_id" FOREIGN KEY ("registration_id") REFERENCES "event_registrations"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "event_registration_status_histories" ADD CONSTRAINT "FK_event_registration_status_histories_changed_by" FOREIGN KEY ("changed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "event_registration_status_histories" DROP CONSTRAINT "FK_event_registration_status_histories_changed_by"`);
        await queryRunner.query(`ALTER TABLE "event_registration_status_histories" DROP CONSTRAINT "FK_event_registration_status_histories_registration_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_event_registration_history"`);
        await queryRunner.query(`DROP TABLE "event_registration_status_histories"`);
    }
}
