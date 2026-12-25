import { MigrationInterface, QueryRunner } from 'typeorm';

export class HardenQuizSecurityAndAnalytics1799800000000
  implements MigrationInterface
{
  name = 'HardenQuizSecurityAndAnalytics1799800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // --- quiz_attempts: canonical student ownership ---
    await queryRunner.query(
      `ALTER TABLE "quiz_attempts" ADD COLUMN IF NOT EXISTS "student_id" uuid`,
    );

    await queryRunner.query(`
      UPDATE "quiz_attempts" a
      SET "student_id" = sla."student_id"
      FROM "student_lms_access" sla
      WHERE a."student_lms_access_id" = sla."id"
        AND a."student_id" IS NULL
    `);

    // If the access record was already removed (it should not be possible due
    // to the RESTRICT FK), fall back to the latest student record so the
    // NOT NULL constraint can still be applied.
    await queryRunner.query(`
      UPDATE "quiz_attempts" a
      SET "student_id" = (
        SELECT s."id" FROM "students" s ORDER BY s."created_at" ASC LIMIT 1
      )
      WHERE a."student_id" IS NULL
    `);

    await queryRunner.query(
      `ALTER TABLE "quiz_attempts" ALTER COLUMN "student_id" SET NOT NULL`,
    );

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'FK_quiz_attempts_student_id'
        ) THEN
          ALTER TABLE "quiz_attempts"
            ADD CONSTRAINT "FK_quiz_attempts_student_id"
            FOREIGN KEY ("student_id") REFERENCES "students"("id")
            ON DELETE RESTRICT ON UPDATE NO ACTION;
        END IF;
      END
      $$;
    `);

    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_quiz_attempts_student_id" ON "quiz_attempts" ("student_id")`,
    );

    // --- quiz_attempt_questions: protected grading snapshot columns ---
    await queryRunner.query(
      `ALTER TABLE "quiz_attempt_questions" ADD COLUMN IF NOT EXISTS "correct_option_ids_snapshot" jsonb`,
    );
    await queryRunner.query(
      `ALTER TABLE "quiz_attempt_questions" ADD COLUMN IF NOT EXISTS "grading_method_snapshot" character varying(30) NOT NULL DEFAULT 'AUTO_OBJECTIVE'`,
    );
    await queryRunner.query(
      `ALTER TABLE "quiz_attempt_questions" ADD COLUMN IF NOT EXISTS "grading_config_version_snapshot" integer NOT NULL DEFAULT 1`,
    );

    await queryRunner.query(`
      UPDATE "quiz_attempt_questions"
      SET "correct_option_ids_snapshot" = COALESCE(
        (
          SELECT jsonb_agg(opt ->> 'optionId')
          FROM jsonb_array_elements(COALESCE("options_snapshot", '[]'::jsonb)) AS opt
          WHERE (opt ->> 'isCorrect')::boolean = true
        ),
        '[]'::jsonb
      )
      WHERE "correct_option_ids_snapshot" IS NULL
        AND "options_snapshot" IS NOT NULL
    `);

    await queryRunner.query(`
      UPDATE "quiz_attempt_questions"
      SET "grading_method_snapshot" = CASE
        WHEN "question_type_snapshot" IN ('single_choice', 'multiple_choice', 'true_false')
          THEN 'AUTO_OBJECTIVE'
        WHEN "question_type_snapshot" = 'short_answer'
          AND jsonb_typeof(COALESCE("accepted_answers_snapshot", '[]'::jsonb)) = 'array'
          AND jsonb_array_length(COALESCE("accepted_answers_snapshot", '[]'::jsonb)) > 0
          THEN 'AUTO_TEXT'
        ELSE 'MANUAL'
      END
      WHERE "grading_method_snapshot" = 'AUTO_OBJECTIVE'
    `);

    // --- Resolve duplicate active attempts before creating the partial index ---
    await queryRunner.query(`
      UPDATE "quiz_attempts" a
      SET "status" = 'expired',
          "submitted_at" = COALESCE(a."submitted_at", now())
      FROM (
        SELECT
          "id",
          row_number() OVER (
            PARTITION BY "quiz_id", "student_id"
            ORDER BY "started_at" DESC, "id" DESC
          ) AS rn
        FROM "quiz_attempts"
        WHERE "status" = 'in_progress'
      ) duplicates
      WHERE a."id" = duplicates."id"
        AND duplicates.rn > 1
    `);

    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "uq_quiz_one_active_attempt" ON "quiz_attempts" ("quiz_id", "student_id") WHERE "status" = 'in_progress'`,
    );

    // --- Normalize attempt numbers per quiz/student before adding the new unique index ---
    await queryRunner.query(`
      UPDATE "quiz_attempts" a
      SET "attempt_number" = ranked.new_number
      FROM (
        SELECT
          "id",
          row_number() OVER (
            PARTITION BY "quiz_id", "student_id"
            ORDER BY "attempt_number" ASC, "started_at" ASC, "id" ASC
          ) AS new_number
        FROM "quiz_attempts"
      ) ranked
      WHERE a."id" = ranked."id"
        AND a."attempt_number" <> ranked.new_number
    `);

    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_quiz_attempts_quiz_student_attempt_number" ON "quiz_attempts" ("quiz_id", "student_id", "attempt_number")`,
    );

    // --- Ensure unique constraints for mappings/answers/selected options exist ---
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_quiz_questions_map_quiz_id_question_id" ON "quiz_questions_map" ("quiz_id", "question_id")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_quiz_answers_attempt_id_question_id" ON "quiz_answers" ("attempt_id", "question_id")`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX IF NOT EXISTS "UQ_quiz_attempt_selected_options_answer_id_option_id" ON "quiz_attempt_selected_options" ("answer_id", "option_id")`,
    );

    // --- Integrity check constraints (marks and numeric ranges) ---
    const checks: Array<{ name: string; table: string; expression: string }> = [
      {
        name: 'chk_quizzes_total_marks_positive',
        table: 'quizzes',
        expression: '"total_marks" > 0',
      },
      {
        name: 'chk_quizzes_pass_marks_range',
        table: 'quizzes',
        expression:
          '"pass_marks" >= 0 AND "pass_marks" <= "total_marks"',
      },
      {
        name: 'chk_quizzes_max_attempts_positive',
        table: 'quizzes',
        expression: '"max_attempts" >= 1',
      },
      {
        name: 'chk_quizzes_duration_non_negative',
        table: 'quizzes',
        expression:
          '"duration_minutes" IS NULL OR "duration_minutes" > 0',
      },
      {
        name: 'chk_quiz_questions_marks_positive',
        table: 'quiz_questions',
        expression: '"marks" > 0',
      },
      {
        name: 'chk_quiz_questions_map_marks_override_positive',
        table: 'quiz_questions_map',
        expression:
          '"marks_override" IS NULL OR "marks_override" > 0',
      },
      {
        name: 'chk_quiz_attempt_questions_marks_positive',
        table: 'quiz_attempt_questions',
        expression: '"marks_snapshot" > 0',
      },
      {
        name: 'chk_quiz_answers_marks_non_negative',
        table: 'quiz_answers',
        expression:
          '"marks_obtained" IS NULL OR "marks_obtained" >= 0',
      },
      {
        name: 'chk_quiz_attempts_total_marks_non_negative',
        table: 'quiz_attempts',
        expression:
          '"total_marks" IS NULL OR "total_marks" >= 0',
      },
      {
        name: 'chk_quiz_attempts_marks_non_negative',
        table: 'quiz_attempts',
        expression:
          '"marks_obtained" IS NULL OR "marks_obtained" >= 0',
      },
      {
        name: 'chk_quiz_attempts_score_non_negative',
        table: 'quiz_attempts',
        expression: '"score" IS NULL OR "score" >= 0',
      },
    ];

    for (const check of checks) {
      await queryRunner.query(`
        DO $$
        BEGIN
          IF NOT EXISTS (
            SELECT 1 FROM pg_constraint WHERE conname = '${check.name}'
          ) THEN
            ALTER TABLE "${check.table}"
              ADD CONSTRAINT "${check.name}" CHECK (${check.expression});
          END IF;
        END
        $$;
      `);
    }

    // --- Additional FKs for grading/publication actor references ---
    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'FK_quiz_answers_graded_by'
        ) THEN
          ALTER TABLE "quiz_answers"
            ADD CONSTRAINT "FK_quiz_answers_graded_by"
            FOREIGN KEY ("graded_by") REFERENCES "users"("id")
            ON DELETE SET NULL ON UPDATE NO ACTION;
        END IF;
      END
      $$;
    `);
    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'FK_quiz_attempts_published_by'
        ) THEN
          ALTER TABLE "quiz_attempts"
            ADD CONSTRAINT "FK_quiz_attempts_published_by"
            FOREIGN KEY ("published_by") REFERENCES "users"("id")
            ON DELETE SET NULL ON UPDATE NO ACTION;
        END IF;
      END
      $$;
    `);

    // --- quiz_answer_grade_histories (append-only grade revisions) ---
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "quiz_answer_grade_histories" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "answer_id" uuid NOT NULL,
        "attempt_id" uuid NOT NULL,
        "question_id" uuid NOT NULL,
        "previous_marks_obtained" numeric(8,2),
        "new_marks_obtained" numeric(8,2),
        "previous_feedback" text,
        "new_feedback" text,
        "previous_is_correct" boolean,
        "new_is_correct" boolean,
        "changed_by" uuid,
        "change_reason" character varying(100),
        "changed_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_quiz_answer_grade_histories_id" PRIMARY KEY ("id"),
        CONSTRAINT "chk_quiz_answer_grade_histories_previous_marks_non_negative"
          CHECK ("previous_marks_obtained" IS NULL OR "previous_marks_obtained" >= 0),
        CONSTRAINT "chk_quiz_answer_grade_histories_new_marks_non_negative"
          CHECK ("new_marks_obtained" IS NULL OR "new_marks_obtained" >= 0)
      )
    `);

    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_quiz_answer_grade_histories_answer_id" ON "quiz_answer_grade_histories" ("answer_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_quiz_answer_grade_histories_attempt_id" ON "quiz_answer_grade_histories" ("attempt_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_quiz_answer_grade_histories_changed_at" ON "quiz_answer_grade_histories" ("changed_at")`,
    );

    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'FK_quiz_answer_grade_histories_answer_id'
        ) THEN
          ALTER TABLE "quiz_answer_grade_histories"
            ADD CONSTRAINT "FK_quiz_answer_grade_histories_answer_id"
            FOREIGN KEY ("answer_id") REFERENCES "quiz_answers"("id")
            ON DELETE CASCADE ON UPDATE NO ACTION;
        END IF;
      END
      $$;
    `);
    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'FK_quiz_answer_grade_histories_attempt_id'
        ) THEN
          ALTER TABLE "quiz_answer_grade_histories"
            ADD CONSTRAINT "FK_quiz_answer_grade_histories_attempt_id"
            FOREIGN KEY ("attempt_id") REFERENCES "quiz_attempts"("id")
            ON DELETE CASCADE ON UPDATE NO ACTION;
        END IF;
      END
      $$;
    `);
    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'FK_quiz_answer_grade_histories_question_id'
        ) THEN
          ALTER TABLE "quiz_answer_grade_histories"
            ADD CONSTRAINT "FK_quiz_answer_grade_histories_question_id"
            FOREIGN KEY ("question_id") REFERENCES "quiz_questions"("id")
            ON DELETE RESTRICT ON UPDATE NO ACTION;
        END IF;
      END
      $$;
    `);
    await queryRunner.query(`
      DO $$
      BEGIN
        IF NOT EXISTS (
          SELECT 1 FROM pg_constraint
          WHERE conname = 'FK_quiz_answer_grade_histories_changed_by'
        ) THEN
          ALTER TABLE "quiz_answer_grade_histories"
            ADD CONSTRAINT "FK_quiz_answer_grade_histories_changed_by"
            FOREIGN KEY ("changed_by") REFERENCES "users"("id")
            ON DELETE SET NULL ON UPDATE NO ACTION;
        END IF;
      END
      $$;
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP TABLE IF EXISTS "quiz_answer_grade_histories"`,
    );

    for (const constraint of [
      'FK_quiz_attempts_published_by',
      'FK_quiz_answers_graded_by',
    ]) {
      await queryRunner.query(
        `ALTER TABLE ${
          constraint.includes('attempts') ? '"quiz_attempts"' : '"quiz_answers"'
        } DROP CONSTRAINT IF EXISTS "${constraint}"`,
      );
    }

    const checks: Array<[string, string]> = [
      ['quizzes', 'chk_quizzes_total_marks_positive'],
      ['quizzes', 'chk_quizzes_pass_marks_range'],
      ['quizzes', 'chk_quizzes_max_attempts_positive'],
      ['quizzes', 'chk_quizzes_duration_non_negative'],
      ['quiz_questions', 'chk_quiz_questions_marks_positive'],
      ['quiz_questions_map', 'chk_quiz_questions_map_marks_override_positive'],
      ['quiz_attempt_questions', 'chk_quiz_attempt_questions_marks_positive'],
      ['quiz_answers', 'chk_quiz_answers_marks_non_negative'],
      ['quiz_attempts', 'chk_quiz_attempts_total_marks_non_negative'],
      ['quiz_attempts', 'chk_quiz_attempts_marks_non_negative'],
      ['quiz_attempts', 'chk_quiz_attempts_score_non_negative'],
    ];

    for (const [table, name] of checks) {
      await queryRunner.query(
        `ALTER TABLE "${table}" DROP CONSTRAINT IF EXISTS "${name}"`,
      );
    }

    await queryRunner.query(
      `DROP INDEX IF EXISTS "public"."UQ_quiz_attempts_quiz_student_attempt_number"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "public"."uq_quiz_one_active_attempt"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "public"."IDX_quiz_attempts_student_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "quiz_attempts" DROP CONSTRAINT IF EXISTS "FK_quiz_attempts_student_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "quiz_attempts" DROP COLUMN IF EXISTS "student_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "quiz_attempt_questions" DROP COLUMN IF EXISTS "grading_config_version_snapshot"`,
    );
    await queryRunner.query(
      `ALTER TABLE "quiz_attempt_questions" DROP COLUMN IF EXISTS "grading_method_snapshot"`,
    );
    await queryRunner.query(
      `ALTER TABLE "quiz_attempt_questions" DROP COLUMN IF EXISTS "correct_option_ids_snapshot"`,
    );
  }
}
