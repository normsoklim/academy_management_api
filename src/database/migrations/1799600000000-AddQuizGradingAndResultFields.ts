import { MigrationInterface, QueryRunner } from "typeorm";

export class AddQuizGradingAndResultFields1799600000000 implements MigrationInterface {
    name = 'AddQuizGradingAndResultFields1799600000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // --- Create the grading status enum type ---
        await queryRunner.query(`CREATE TYPE "public"."quiz_grading_status_enum" AS ENUM ('PENDING', 'PARTIALLY_GRADED', 'GRADED')`);

        // --- quiz_questions: short-answer answer key configuration ---
        await queryRunner.query(`ALTER TABLE "quiz_questions" ADD COLUMN IF NOT EXISTS "accepted_answers" JSONB`);
        await queryRunner.query(`ALTER TABLE "quiz_questions" ADD COLUMN IF NOT EXISTS "case_sensitive" BOOLEAN NOT NULL DEFAULT FALSE`);

        // --- quiz_attempts: grading and publication metadata ---
        await queryRunner.query(`ALTER TABLE "quiz_attempts" ADD COLUMN IF NOT EXISTS "grading_status" "quiz_grading_status_enum" NOT NULL DEFAULT 'PENDING'`);
        await queryRunner.query(`ALTER TABLE "quiz_attempts" ADD COLUMN IF NOT EXISTS "result_published_at" TIMESTAMP WITH TIME ZONE`);
        await queryRunner.query(`ALTER TABLE "quiz_attempts" ADD COLUMN IF NOT EXISTS "published_by" UUID`);
        await queryRunner.query(`ALTER TABLE "quiz_attempts" ADD COLUMN IF NOT EXISTS "is_passed" BOOLEAN`);
        await queryRunner.query(`ALTER TABLE "quiz_attempts" ADD COLUMN IF NOT EXISTS "total_marks" numeric(8,2)`);
        await queryRunner.query(`ALTER TABLE "quiz_attempts" ADD COLUMN IF NOT EXISTS "marks_obtained" numeric(8,2)`);
        await queryRunner.query(`ALTER TABLE "quiz_attempts" ADD COLUMN IF NOT EXISTS "is_published" BOOLEAN NOT NULL DEFAULT FALSE`);

        // --- quiz_answers: grading fields (rename awarded_marks -> marks_obtained) ---
        await queryRunner.query(`
            DO $$
            BEGIN
                IF EXISTS (
                    SELECT 1 FROM information_schema.columns
                    WHERE table_name = 'quiz_answers' AND column_name = 'awarded_marks'
                ) THEN
                    ALTER TABLE "quiz_answers" RENAME COLUMN "awarded_marks" TO "marks_obtained";
                END IF;
            END
            $$;
        `);
        await queryRunner.query(`ALTER TABLE "quiz_answers" ADD COLUMN IF NOT EXISTS "marks_obtained" numeric(8,2)`);
        await queryRunner.query(`ALTER TABLE "quiz_answers" ADD COLUMN IF NOT EXISTS "graded_by" UUID`);
        await queryRunner.query(`ALTER TABLE "quiz_answers" ADD COLUMN IF NOT EXISTS "grading_feedback" TEXT`);
        await queryRunner.query(`ALTER TABLE "quiz_answers" ADD COLUMN IF NOT EXISTS "graded_at" TIMESTAMP WITH TIME ZONE`);

        // --- quizzes: result visibility settings ---
        await queryRunner.query(`ALTER TABLE "quizzes" ADD COLUMN IF NOT EXISTS "show_results" BOOLEAN NOT NULL DEFAULT FALSE`);
        await queryRunner.query(`ALTER TABLE "quizzes" ADD COLUMN IF NOT EXISTS "show_feedback" BOOLEAN NOT NULL DEFAULT TRUE`);

        // --- quiz_attempt_questions: immutable short-answer grading snapshot ---
        await queryRunner.query(`ALTER TABLE "quiz_attempt_questions" ADD COLUMN IF NOT EXISTS "accepted_answers_snapshot" JSONB`);
        await queryRunner.query(`ALTER TABLE "quiz_attempt_questions" ADD COLUMN IF NOT EXISTS "case_sensitive_snapshot" BOOLEAN NOT NULL DEFAULT FALSE`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        // --- quiz_attempt_questions ---
        await queryRunner.query(`ALTER TABLE "quiz_attempt_questions" DROP COLUMN IF EXISTS "case_sensitive_snapshot"`);
        await queryRunner.query(`ALTER TABLE "quiz_attempt_questions" DROP COLUMN IF EXISTS "accepted_answers_snapshot"`);

        // --- quizzes ---
        await queryRunner.query(`ALTER TABLE "quizzes" DROP COLUMN IF EXISTS "show_feedback"`);
        await queryRunner.query(`ALTER TABLE "quizzes" DROP COLUMN IF EXISTS "show_results"`);

        // --- quiz_answers ---
        await queryRunner.query(`ALTER TABLE "quiz_answers" DROP COLUMN IF EXISTS "graded_at"`);
        await queryRunner.query(`ALTER TABLE "quiz_answers" DROP COLUMN IF EXISTS "grading_feedback"`);
        await queryRunner.query(`ALTER TABLE "quiz_answers" DROP COLUMN IF EXISTS "graded_by"`);
        await queryRunner.query(`ALTER TABLE "quiz_answers" DROP COLUMN IF EXISTS "marks_obtained"`);
        await queryRunner.query(`
            DO $$
            BEGIN
                IF NOT EXISTS (
                    SELECT 1 FROM information_schema.columns
                    WHERE table_name = 'quiz_answers' AND column_name = 'awarded_marks'
                ) THEN
                    ALTER TABLE "quiz_answers" ADD COLUMN "awarded_marks" numeric(8,2);
                END IF;
            END
            $$;
        `);

        // --- quiz_attempts ---
        await queryRunner.query(`ALTER TABLE "quiz_attempts" DROP COLUMN IF EXISTS "is_published"`);
        await queryRunner.query(`ALTER TABLE "quiz_attempts" DROP COLUMN IF EXISTS "marks_obtained"`);
        await queryRunner.query(`ALTER TABLE "quiz_attempts" DROP COLUMN IF EXISTS "total_marks"`);
        await queryRunner.query(`ALTER TABLE "quiz_attempts" DROP COLUMN IF EXISTS "is_passed"`);
        await queryRunner.query(`ALTER TABLE "quiz_attempts" DROP COLUMN IF EXISTS "published_by"`);
        await queryRunner.query(`ALTER TABLE "quiz_attempts" DROP COLUMN IF EXISTS "result_published_at"`);
        await queryRunner.query(`ALTER TABLE "quiz_attempts" DROP COLUMN IF EXISTS "grading_status"`);

        // --- quiz_questions ---
        await queryRunner.query(`ALTER TABLE "quiz_questions" DROP COLUMN IF EXISTS "case_sensitive"`);
        await queryRunner.query(`ALTER TABLE "quiz_questions" DROP COLUMN IF EXISTS "accepted_answers"`);

        // --- Drop the grading status enum type ---
        await queryRunner.query(`DROP TYPE "public"."quiz_grading_status_enum"`);
    }
}
