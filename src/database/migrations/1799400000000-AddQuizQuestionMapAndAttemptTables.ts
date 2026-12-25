import { MigrationInterface, QueryRunner } from "typeorm";

export class AddQuizQuestionMapAndAttemptTables1799400000000 implements MigrationInterface {
    name = 'AddQuizQuestionMapAndAttemptTables1799400000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // --- quiz_questions_map (reusable question bank mapping) ---
        await queryRunner.query(`CREATE TABLE "quiz_questions_map" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "quiz_id" uuid NOT NULL, "question_id" uuid NOT NULL, "marks_override" numeric(8,2), "display_order" integer NOT NULL DEFAULT 0, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_quiz_questions_map_id" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_quiz_questions_map_quiz_id_question_id" ON "quiz_questions_map"  ("quiz_id", "question_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_quiz_questions_map_quiz_id" ON "quiz_questions_map"  ("quiz_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_quiz_questions_map_question_id" ON "quiz_questions_map"  ("question_id") `);

        await queryRunner.query(`ALTER TABLE "quiz_questions_map" ADD CONSTRAINT "FK_quiz_questions_map_quiz_id" FOREIGN KEY ("quiz_id") REFERENCES "quizzes"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "quiz_questions_map" ADD CONSTRAINT "FK_quiz_questions_map_question_id" FOREIGN KEY ("question_id") REFERENCES "quiz_questions"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);

        // --- quiz_attempt_questions (question snapshot per attempt) ---
        await queryRunner.query(`CREATE TABLE "quiz_attempt_questions" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "attempt_id" uuid NOT NULL, "question_id" uuid NOT NULL, "question_text_snapshot" text NOT NULL, "question_type_snapshot" character varying(30) NOT NULL, "marks_snapshot" numeric(8,2) NOT NULL, "options_snapshot" jsonb, "display_order" integer NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_quiz_attempt_questions_id" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_quiz_attempt_questions_attempt_id_question_id" ON "quiz_attempt_questions"  ("attempt_id", "question_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_quiz_attempt_questions_attempt_id" ON "quiz_attempt_questions"  ("attempt_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_quiz_attempt_questions_question_id" ON "quiz_attempt_questions"  ("question_id") `);

        await queryRunner.query(`ALTER TABLE "quiz_attempt_questions" ADD CONSTRAINT "FK_quiz_attempt_questions_attempt_id" FOREIGN KEY ("attempt_id") REFERENCES "quiz_attempts"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "quiz_attempt_questions" ADD CONSTRAINT "FK_quiz_attempt_questions_question_id" FOREIGN KEY ("question_id") REFERENCES "quiz_questions"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);

        // --- quiz_attempt_selected_options (normalized selected options) ---
        await queryRunner.query(`CREATE TABLE "quiz_attempt_selected_options" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "answer_id" uuid NOT NULL, "option_id" uuid NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_quiz_attempt_selected_options_id" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_quiz_attempt_selected_options_answer_id_option_id" ON "quiz_attempt_selected_options"  ("answer_id", "option_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_quiz_attempt_selected_options_answer_id" ON "quiz_attempt_selected_options"  ("answer_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_quiz_attempt_selected_options_option_id" ON "quiz_attempt_selected_options"  ("option_id") `);

        await queryRunner.query(`ALTER TABLE "quiz_attempt_selected_options" ADD CONSTRAINT "FK_quiz_attempt_selected_options_answer_id" FOREIGN KEY ("answer_id") REFERENCES "quiz_answers"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "quiz_attempt_selected_options" ADD CONSTRAINT "FK_quiz_attempt_selected_options_option_id" FOREIGN KEY ("option_id") REFERENCES "quiz_question_options"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "quiz_attempt_selected_options" DROP CONSTRAINT "FK_quiz_attempt_selected_options_option_id"`);
        await queryRunner.query(`ALTER TABLE "quiz_attempt_selected_options" DROP CONSTRAINT "FK_quiz_attempt_selected_options_answer_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_quiz_attempt_selected_options_option_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_quiz_attempt_selected_options_answer_id"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_quiz_attempt_selected_options_answer_id_option_id"`);
        await queryRunner.query(`DROP TABLE "quiz_attempt_selected_options"`);

        await queryRunner.query(`ALTER TABLE "quiz_attempt_questions" DROP CONSTRAINT "FK_quiz_attempt_questions_question_id"`);
        await queryRunner.query(`ALTER TABLE "quiz_attempt_questions" DROP CONSTRAINT "FK_quiz_attempt_questions_attempt_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_quiz_attempt_questions_question_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_quiz_attempt_questions_attempt_id"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_quiz_attempt_questions_attempt_id_question_id"`);
        await queryRunner.query(`DROP TABLE "quiz_attempt_questions"`);

        await queryRunner.query(`ALTER TABLE "quiz_questions_map" DROP CONSTRAINT "FK_quiz_questions_map_question_id"`);
        await queryRunner.query(`ALTER TABLE "quiz_questions_map" DROP CONSTRAINT "FK_quiz_questions_map_quiz_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_quiz_questions_map_question_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_quiz_questions_map_quiz_id"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_quiz_questions_map_quiz_id_question_id"`);
        await queryRunner.query(`DROP TABLE "quiz_questions_map"`);
    }
}
