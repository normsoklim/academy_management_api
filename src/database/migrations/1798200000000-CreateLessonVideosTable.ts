import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateLessonVideosTable1798200000000 implements MigrationInterface {
    name = 'CreateLessonVideosTable1798200000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // --- Enum ---
        await queryRunner.query(`CREATE TYPE "public"."video_processing_status_enum" AS ENUM('UPLOADING', 'READY', 'FAILED')`);

        // --- Lesson videos table ---
        await queryRunner.query(`CREATE TABLE "lesson_videos" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "lesson_id" uuid NOT NULL, "storage_provider" character varying(30) NOT NULL DEFAULT 'R2', "storage_bucket" character varying(150) NOT NULL, "storage_key" text NOT NULL, "original_filename" character varying(255) NOT NULL, "mime_type" character varying(150) NOT NULL, "file_size_bytes" bigint NOT NULL, "duration_seconds" integer, "width" integer, "height" integer, "processing_status" "public"."video_processing_status_enum" NOT NULL DEFAULT 'UPLOADING', "is_active" boolean NOT NULL DEFAULT false, "uploaded_by" uuid NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_lesson_videos_id" PRIMARY KEY ("id"), CONSTRAINT "UQ_lesson_videos_storage_key" UNIQUE ("storage_key"))`);

        // --- Indexes ---
        await queryRunner.query(`CREATE INDEX "IDX_lesson_videos_lesson_id" ON "lesson_videos"  ("lesson_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_lesson_videos_processing_status" ON "lesson_videos"  ("processing_status") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "IDX_lesson_videos_one_active_per_lesson" ON "lesson_videos"  ("lesson_id") WHERE "is_active" = TRUE AND "deleted_at" IS NULL`);

        // --- Foreign keys ---
        await queryRunner.query(`ALTER TABLE "lesson_videos" ADD CONSTRAINT "FK_lesson_videos_lesson_id" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "lesson_videos" ADD CONSTRAINT "FK_lesson_videos_uploaded_by" FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);

        // --- Check constraints ---
        await queryRunner.query(`ALTER TABLE "lesson_videos" ADD CONSTRAINT "chk_lesson_video_file_size" CHECK ("file_size_bytes" > 0)`);
        await queryRunner.query(`ALTER TABLE "lesson_videos" ADD CONSTRAINT "chk_lesson_video_duration" CHECK ("duration_seconds" IS NULL OR "duration_seconds" > 0)`);
        await queryRunner.query(`ALTER TABLE "lesson_videos" ADD CONSTRAINT "chk_lesson_video_width" CHECK ("width" IS NULL OR "width" > 0)`);
        await queryRunner.query(`ALTER TABLE "lesson_videos" ADD CONSTRAINT "chk_lesson_video_height" CHECK ("height" IS NULL OR "height" > 0)`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        // --- Check constraints ---
        await queryRunner.query(`ALTER TABLE "lesson_videos" DROP CONSTRAINT "chk_lesson_video_height"`);
        await queryRunner.query(`ALTER TABLE "lesson_videos" DROP CONSTRAINT "chk_lesson_video_width"`);
        await queryRunner.query(`ALTER TABLE "lesson_videos" DROP CONSTRAINT "chk_lesson_video_duration"`);
        await queryRunner.query(`ALTER TABLE "lesson_videos" DROP CONSTRAINT "chk_lesson_video_file_size"`);

        // --- Foreign keys ---
        await queryRunner.query(`ALTER TABLE "lesson_videos" DROP CONSTRAINT "FK_lesson_videos_uploaded_by"`);
        await queryRunner.query(`ALTER TABLE "lesson_videos" DROP CONSTRAINT "FK_lesson_videos_lesson_id"`);

        // --- Indexes ---
        await queryRunner.query(`DROP INDEX "public"."IDX_lesson_videos_one_active_per_lesson"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_lesson_videos_processing_status"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_lesson_videos_lesson_id"`);

        // --- Table ---
        await queryRunner.query(`DROP TABLE "lesson_videos"`);

        // --- Enum ---
        await queryRunner.query(`DROP TYPE "public"."video_processing_status_enum"`);
    }

}
