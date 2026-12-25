import { MigrationInterface, QueryRunner } from "typeorm";

export class AddQuizPublishAndAttemptFields1799500000000 implements MigrationInterface {
    name = 'AddQuizPublishAndAttemptFields1799500000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "quizzes" ADD "start_at" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "quizzes" ADD "end_at" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "quizzes" ADD "published_at" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "quiz_attempts" ADD "expires_at" TIMESTAMP WITH TIME ZONE`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "quiz_attempts" DROP COLUMN "expires_at"`);
        await queryRunner.query(`ALTER TABLE "quizzes" DROP COLUMN "published_at"`);
        await queryRunner.query(`ALTER TABLE "quizzes" DROP COLUMN "end_at"`);
        await queryRunner.query(`ALTER TABLE "quizzes" DROP COLUMN "start_at"`);
    }
}
