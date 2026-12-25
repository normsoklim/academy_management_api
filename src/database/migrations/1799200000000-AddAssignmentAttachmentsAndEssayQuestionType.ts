import { MigrationInterface, QueryRunner } from "typeorm";

export class AddAssignmentAttachmentsAndEssayQuestionType1799200000000 implements MigrationInterface {
    name = 'AddAssignmentAttachmentsAndEssayQuestionType1799200000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // --- Add ESSAY to quiz question type enum ---
        await queryRunner.query(`ALTER TYPE "public"."quiz_question_type_enum" ADD VALUE 'essay'`);

        // --- Assignment attachments (instruction files for assignments) ---
        await queryRunner.query(`CREATE TABLE "assignment_attachments" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "assignment_id" uuid NOT NULL, "file_name" character varying(255) NOT NULL, "storage_key" text NOT NULL, "mime_type" character varying(150) NOT NULL, "file_size_bytes" bigint NOT NULL, "uploaded_at" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "PK_assignment_attachments_id" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_assignment_attachments_assignment_id" ON "assignment_attachments"  ("assignment_id") `);

        // --- Foreign keys ---
        await queryRunner.query(`ALTER TABLE "assignment_attachments" ADD CONSTRAINT "FK_assignment_attachments_assignment_id" FOREIGN KEY ("assignment_id") REFERENCES "assignments"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        // --- Foreign keys ---
        await queryRunner.query(`ALTER TABLE "assignment_attachments" DROP CONSTRAINT "FK_assignment_attachments_assignment_id"`);

        // --- Indexes ---
        await queryRunner.query(`DROP INDEX "public"."IDX_assignment_attachments_assignment_id"`);

        // --- Tables ---
        await queryRunner.query(`DROP TABLE "assignment_attachments"`);

        // --- Note: PostgreSQL does not support removing enum values.
        // The 'essay' value remains in quiz_question_type_enum after rollback.
    }
}
