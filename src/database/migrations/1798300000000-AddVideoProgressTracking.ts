import { MigrationInterface, QueryRunner } from "typeorm";

export class AddVideoProgressTracking1798300000000 implements MigrationInterface {
    name = 'AddVideoProgressTracking1798300000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "lesson_progress" ADD COLUMN "video_watched_seconds" integer NOT NULL DEFAULT 0`);
        await queryRunner.query(`ALTER TABLE "lesson_progress" ADD COLUMN "video_duration_seconds" integer`);
        await queryRunner.query(`ALTER TABLE "lesson_progress" ADD COLUMN "last_video_position_seconds" integer NOT NULL DEFAULT 0`);

        await queryRunner.query(`ALTER TABLE "lesson_progress" ADD CONSTRAINT "CHK_video_watched_seconds" CHECK ("video_watched_seconds" >= 0)`);
        await queryRunner.query(`ALTER TABLE "lesson_progress" ADD CONSTRAINT "CHK_video_duration_seconds" CHECK ("video_duration_seconds" IS NULL OR "video_duration_seconds" > 0)`);
        await queryRunner.query(`ALTER TABLE "lesson_progress" ADD CONSTRAINT "CHK_last_video_position_seconds" CHECK ("last_video_position_seconds" >= 0)`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "lesson_progress" DROP CONSTRAINT "CHK_last_video_position_seconds"`);
        await queryRunner.query(`ALTER TABLE "lesson_progress" DROP CONSTRAINT "CHK_video_duration_seconds"`);
        await queryRunner.query(`ALTER TABLE "lesson_progress" DROP CONSTRAINT "CHK_video_watched_seconds"`);

        await queryRunner.query(`ALTER TABLE "lesson_progress" DROP COLUMN "last_video_position_seconds"`);
        await queryRunner.query(`ALTER TABLE "lesson_progress" DROP COLUMN "video_duration_seconds"`);
        await queryRunner.query(`ALTER TABLE "lesson_progress" DROP COLUMN "video_watched_seconds"`);
    }

}
