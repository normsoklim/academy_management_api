import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateAttendanceTables1798600000000 implements MigrationInterface {
    name = 'CreateAttendanceTables1798600000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // --- 1. attendance_sessions table ---
        await queryRunner.query(`CREATE TABLE "attendance_sessions" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "batch_id" uuid NOT NULL, "course_id" uuid, "trainer_id" uuid, "session_title" varchar(255), "session_date" date NOT NULL, "start_time" TIMESTAMP WITH TIME ZONE, "end_time" TIMESTAMP WITH TIME ZONE, "status" varchar(30) NOT NULL DEFAULT 'DRAFT', "notes" text, "created_by" uuid, "submitted_by" uuid, "submitted_at" TIMESTAMP WITH TIME ZONE, "locked_at" TIMESTAMP WITH TIME ZONE, "updated_by" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_attendance_sessions_id" PRIMARY KEY ("id"), CONSTRAINT "UQ_attendance_sessions_batch_date" UNIQUE ("batch_id", "session_date"), CONSTRAINT "CHK_attendance_sessions_time" CHECK ("end_time" > "start_time"), CONSTRAINT "CHK_attendance_sessions_status" CHECK ("status" IN ('DRAFT', 'SUBMITTED', 'LOCKED', 'CANCELLED')), CONSTRAINT "FK_attendance_sessions_batch_id" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE RESTRICT ON UPDATE NO ACTION)`);

        await queryRunner.query(`CREATE INDEX "IDX_attendance_sessions_batch_id" ON "attendance_sessions"  ("batch_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_attendance_sessions_course_id" ON "attendance_sessions"  ("course_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_attendance_sessions_trainer_id" ON "attendance_sessions"  ("trainer_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_attendance_sessions_session_date" ON "attendance_sessions"  ("session_date") `);
        await queryRunner.query(`CREATE INDEX "IDX_attendance_sessions_status" ON "attendance_sessions"  ("status") `);

        // --- 2. attendance_records table ---
        await queryRunner.query(`CREATE TABLE "attendance_records" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "session_id" uuid NOT NULL, "student_id" uuid NOT NULL, "status" varchar(30), "arrival_time" TIMESTAMP WITH TIME ZONE, "remarks" text, "marked_by" uuid, "marked_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_attendance_records_id" PRIMARY KEY ("id"), CONSTRAINT "UQ_attendance_records_session_student" UNIQUE ("session_id", "student_id"), CONSTRAINT "CHK_attendance_records_status" CHECK ("status" IS NULL OR "status" IN ('PRESENT', 'ABSENT', 'LATE', 'EXCUSED')), CONSTRAINT "FK_attendance_records_session_id" FOREIGN KEY ("session_id") REFERENCES "attendance_sessions"("id") ON DELETE CASCADE ON UPDATE NO ACTION, CONSTRAINT "FK_attendance_records_student_id" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE NO ACTION, CONSTRAINT "FK_attendance_records_marked_by" FOREIGN KEY ("marked_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION)`);

        await queryRunner.query(`CREATE INDEX "IDX_attendance_records_session_id" ON "attendance_records"  ("session_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_attendance_records_student_id" ON "attendance_records"  ("student_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_attendance_records_session_status" ON "attendance_records"  ("session_id", "status") `);
        await queryRunner.query(`CREATE INDEX "IDX_attendance_records_status" ON "attendance_records"  ("status") `);

        // --- 3. attendance_status_histories table ---
        await queryRunner.query(`CREATE TABLE "attendance_status_histories" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "attendance_record_id" uuid NOT NULL, "previous_status" varchar(30), "new_status" varchar(30), "action_type" varchar(40) NOT NULL, "reason" text, "changed_by" uuid NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_attendance_status_histories_id" PRIMARY KEY ("id"), CONSTRAINT "CHK_attendance_status_histories_previous_status" CHECK ("previous_status" IS NULL OR "previous_status" IN ('PRESENT', 'ABSENT', 'LATE', 'EXCUSED')), CONSTRAINT "CHK_attendance_status_histories_new_status" CHECK ("new_status" IS NULL OR "new_status" IN ('PRESENT', 'ABSENT', 'LATE', 'EXCUSED')), CONSTRAINT "CHK_attendance_status_histories_action_type" CHECK ("action_type" IN ('INITIAL_MARK', 'BULK_MARK', 'INDIVIDUAL_UPDATE', 'CORRECTION', 'EXCUSE_APPROVED', 'ADMIN_UPDATE')), CONSTRAINT "FK_attendance_status_histories_record_id" FOREIGN KEY ("attendance_record_id") REFERENCES "attendance_records"("id") ON DELETE CASCADE ON UPDATE NO ACTION)`);

        await queryRunner.query(`CREATE INDEX "IDX_attendance_history_record_created" ON "attendance_status_histories"  ("attendance_record_id", "created_at" DESC) `);
        await queryRunner.query(`CREATE INDEX "IDX_attendance_history_changed_by" ON "attendance_status_histories"  ("changed_by") `);

        // --- 4. attendance_excuses table ---
        await queryRunner.query(`CREATE TABLE "attendance_excuses" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "attendance_record_id" uuid NOT NULL, "student_id" uuid NOT NULL, "reason" text NOT NULL, "evidence_file_key" varchar(500), "status" varchar(30) NOT NULL DEFAULT 'PENDING', "reviewed_by" uuid, "reviewed_at" TIMESTAMP WITH TIME ZONE, "review_note" text, "requested_by" uuid NOT NULL, "requested_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_attendance_excuses_id" PRIMARY KEY ("id"), CONSTRAINT "CHK_attendance_excuses_status" CHECK ("status" IN ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED')), CONSTRAINT "FK_attendance_excuses_attendance_record_id" FOREIGN KEY ("attendance_record_id") REFERENCES "attendance_records"("id") ON DELETE RESTRICT ON UPDATE NO ACTION, CONSTRAINT "FK_attendance_excuses_student_id" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE NO ACTION, CONSTRAINT "FK_attendance_excuses_reviewed_by" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION, CONSTRAINT "FK_attendance_excuses_requested_by" FOREIGN KEY ("requested_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION)`);

        await queryRunner.query(`CREATE INDEX "IDX_attendance_excuses_student_created" ON "attendance_excuses"  ("student_id", "created_at" DESC) `);
        await queryRunner.query(`CREATE INDEX "IDX_attendance_excuses_status_created" ON "attendance_excuses"  ("status", "created_at" DESC) `);
        await queryRunner.query(`CREATE INDEX "IDX_attendance_excuses_record_id" ON "attendance_excuses"  ("attendance_record_id") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "uq_attendance_excuse_pending" ON "attendance_excuses" ("attendance_record_id") WHERE "status" = 'PENDING' `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."uq_attendance_excuse_pending"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_attendance_excuses_record_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_attendance_excuses_status_created"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_attendance_excuses_student_created"`);

        await queryRunner.query(`ALTER TABLE "attendance_excuses" DROP CONSTRAINT "FK_attendance_excuses_requested_by"`);
        await queryRunner.query(`ALTER TABLE "attendance_excuses" DROP CONSTRAINT "FK_attendance_excuses_reviewed_by"`);
        await queryRunner.query(`ALTER TABLE "attendance_excuses" DROP CONSTRAINT "FK_attendance_excuses_student_id"`);
        await queryRunner.query(`ALTER TABLE "attendance_excuses" DROP CONSTRAINT "FK_attendance_excuses_attendance_record_id"`);
        await queryRunner.query(`DROP TABLE "attendance_excuses"`);

        await queryRunner.query(`DROP INDEX "public"."IDX_attendance_history_changed_by"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_attendance_history_record_created"`);

        await queryRunner.query(`ALTER TABLE "attendance_status_histories" DROP CONSTRAINT "FK_attendance_status_histories_record_id"`);
        await queryRunner.query(`DROP TABLE "attendance_status_histories"`);

        await queryRunner.query(`DROP INDEX "public"."IDX_attendance_records_status"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_attendance_records_session_status"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_attendance_records_student_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_attendance_records_session_id"`);

        await queryRunner.query(`ALTER TABLE "attendance_records" DROP CONSTRAINT "FK_attendance_records_marked_by"`);
        await queryRunner.query(`ALTER TABLE "attendance_records" DROP CONSTRAINT "FK_attendance_records_student_id"`);
        await queryRunner.query(`ALTER TABLE "attendance_records" DROP CONSTRAINT "FK_attendance_records_session_id"`);
        await queryRunner.query(`DROP TABLE "attendance_records"`);

        await queryRunner.query(`DROP INDEX "public"."IDX_attendance_sessions_status"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_attendance_sessions_session_date"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_attendance_sessions_trainer_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_attendance_sessions_course_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_attendance_sessions_batch_id"`);

        await queryRunner.query(`ALTER TABLE "attendance_sessions" DROP CONSTRAINT "FK_attendance_sessions_batch_id"`);
        await queryRunner.query(`DROP TABLE "attendance_sessions"`);
    }

}
