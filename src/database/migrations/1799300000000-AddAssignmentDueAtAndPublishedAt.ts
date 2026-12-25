import { MigrationInterface, QueryRunner } from "typeorm";

export class AddAssignmentDueAtAndPublishedAt1799300000000 implements MigrationInterface {
    name = 'AddAssignmentDueAtAndPublishedAt1799300000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "assignments" ADD "due_at" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "assignments" ADD "allow_late_submission" boolean NOT NULL DEFAULT false`);
        await queryRunner.query(`ALTER TABLE "assignments" ADD "published_at" TIMESTAMP WITH TIME ZONE`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "assignments" DROP COLUMN "published_at"`);
        await queryRunner.query(`ALTER TABLE "assignments" DROP COLUMN "allow_late_submission"`);
        await queryRunner.query(`ALTER TABLE "assignments" DROP COLUMN "due_at"`);
    }
}
