import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateEventRegistrationsTable1798500003000 implements MigrationInterface {
    name = 'CreateEventRegistrationsTable1798500003000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "public"."event_registrations_participant_type_enum" AS ENUM('STUDENT', 'TRAINER', 'STAFF', 'GUEST')`);
        await queryRunner.query(`CREATE TYPE "public"."event_registrations_status_enum" AS ENUM('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED', 'WAITLISTED')`);

        await queryRunner.query(`CREATE TABLE "event_registrations" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "event_id" uuid NOT NULL, "participant_type" "public"."event_registrations_participant_type_enum" NOT NULL, "user_id" uuid, "student_id" uuid, "trainer_id" uuid, "full_name" character varying(200) NOT NULL, "email" character varying(255) NOT NULL, "phone_number" character varying(30), "status" "public"."event_registrations_status_enum" NOT NULL DEFAULT 'PENDING', "waitlist_position" integer, "registration_note" text, "rejection_reason" text, "cancellation_reason" text, "reviewed_by" uuid, "reviewed_at" TIMESTAMP WITH TIME ZONE, "registered_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "cancelled_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_event_registrations_id" PRIMARY KEY ("id"))`);

        await queryRunner.query(`CREATE INDEX "IDX_event_registrations_event_status" ON "event_registrations" ("event_id", "status") `);
        await queryRunner.query(`CREATE INDEX "IDX_event_registrations_user" ON "event_registrations" ("user_id", "registered_at" DESC) `);
        await queryRunner.query(`CREATE INDEX "IDX_event_registrations_waitlist" ON "event_registrations" ("event_id", "waitlist_position") `);

        await queryRunner.query(`ALTER TABLE "event_registrations" ADD CONSTRAINT "FK_event_registrations_event_id" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "event_registrations" ADD CONSTRAINT "FK_event_registrations_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "event_registrations" ADD CONSTRAINT "FK_event_registrations_student_id" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "event_registrations" ADD CONSTRAINT "FK_event_registrations_trainer_id" FOREIGN KEY ("trainer_id") REFERENCES "trainers"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);

        await queryRunner.query(`CREATE UNIQUE INDEX "uq_event_registration_user" ON "event_registrations" ("event_id", "user_id") WHERE "user_id" IS NOT NULL AND "deleted_at" IS NULL`);
        await queryRunner.query(`CREATE UNIQUE INDEX "uq_event_registration_guest_email" ON "event_registrations" ("event_id", LOWER("email")) WHERE "participant_type" = 'GUEST' AND "deleted_at" IS NULL`);

        await queryRunner.query(`ALTER TABLE "event_registrations" ADD CONSTRAINT "chk_event_waitlist_position" CHECK ("waitlist_position" IS NULL OR "waitlist_position" > 0)`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "event_registrations" DROP CONSTRAINT "chk_event_waitlist_position"`);
        await queryRunner.query(`DROP INDEX "public"."uq_event_registration_guest_email"`);
        await queryRunner.query(`DROP INDEX "public"."uq_event_registration_user"`);
        await queryRunner.query(`ALTER TABLE "event_registrations" DROP CONSTRAINT "FK_event_registrations_trainer_id"`);
        await queryRunner.query(`ALTER TABLE "event_registrations" DROP CONSTRAINT "FK_event_registrations_student_id"`);
        await queryRunner.query(`ALTER TABLE "event_registrations" DROP CONSTRAINT "FK_event_registrations_user_id"`);
        await queryRunner.query(`ALTER TABLE "event_registrations" DROP CONSTRAINT "FK_event_registrations_event_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_event_registrations_waitlist"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_event_registrations_user"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_event_registrations_event_status"`);
        await queryRunner.query(`DROP TABLE "event_registrations"`);
        await queryRunner.query(`DROP TYPE "public"."event_registrations_status_enum"`);
        await queryRunner.query(`DROP TYPE "public"."event_registrations_participant_type_enum"`);
    }
}
