import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateLmsTables1798100000000 implements MigrationInterface {
    name = 'CreateLmsTables1798100000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // --- Enums ---
        await queryRunner.query(`CREATE TYPE "public"."learning_module_status_enum" AS ENUM('draft', 'published', 'archived')`);
        await queryRunner.query(`CREATE TYPE "public"."lesson_type_enum" AS ENUM('text', 'video', 'mixed')`);
        await queryRunner.query(`CREATE TYPE "public"."lesson_status_enum" AS ENUM('draft', 'published', 'archived')`);
        await queryRunner.query(`CREATE TYPE "public"."learning_material_type_enum" AS ENUM('pdf', 'document', 'presentation', 'image', 'video', 'audio', 'link', 'other')`);
        await queryRunner.query(`CREATE TYPE "public"."batch_learning_release_mode_enum" AS ENUM('all_at_once', 'scheduled')`);
        await queryRunner.query(`CREATE TYPE "public"."batch_learning_status_enum" AS ENUM('draft', 'active', 'closed')`);
        await queryRunner.query(`CREATE TYPE "public"."student_lms_access_status_enum" AS ENUM('active', 'suspended', 'revoked', 'expired')`);
        await queryRunner.query(`CREATE TYPE "public"."lesson_progress_status_enum" AS ENUM('not_started', 'in_progress', 'completed')`);
        await queryRunner.query(`CREATE TYPE "public"."assignment_status_enum" AS ENUM('draft', 'published', 'archived')`);
        await queryRunner.query(`CREATE TYPE "public"."assignment_submission_status_enum" AS ENUM('draft', 'submitted', 'late', 'graded', 'returned')`);
        await queryRunner.query(`CREATE TYPE "public"."quiz_status_enum" AS ENUM('draft', 'published', 'archived')`);
        await queryRunner.query(`CREATE TYPE "public"."quiz_question_type_enum" AS ENUM('single_choice', 'multiple_choice', 'true_false', 'short_answer')`);
        await queryRunner.query(`CREATE TYPE "public"."quiz_attempt_status_enum" AS ENUM('in_progress', 'submitted', 'graded', 'expired')`);

        // --- Learning content ---
        await queryRunner.query(`CREATE TABLE "learning_modules" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "course_id" uuid NOT NULL, "title" character varying(200) NOT NULL, "description" text, "display_order" integer NOT NULL, "status" "public"."learning_module_status_enum" NOT NULL DEFAULT 'draft', "created_by" uuid, "updated_by" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_learning_modules_id" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "lessons" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "module_id" uuid NOT NULL, "title" character varying(200) NOT NULL, "description" text, "lesson_type" "public"."lesson_type_enum" NOT NULL, "content" text, "duration_minutes" integer NOT NULL DEFAULT 0, "is_required" boolean NOT NULL DEFAULT true, "display_order" integer NOT NULL, "status" "public"."lesson_status_enum" NOT NULL DEFAULT 'draft', "published_at" TIMESTAMP WITH TIME ZONE, "created_by" uuid, "updated_by" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_lessons_id" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "learning_materials" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "lesson_id" uuid NOT NULL, "title" character varying(200) NOT NULL, "description" text, "material_type" "public"."learning_material_type_enum" NOT NULL, "storage_key" text, "original_filename" character varying(255), "mime_type" character varying(150), "file_size_bytes" bigint, "external_url" text, "display_order" integer NOT NULL DEFAULT 1, "is_downloadable" boolean NOT NULL DEFAULT true, "created_by" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_learning_materials_id" PRIMARY KEY ("id"))`);

        // --- Batch delivery ---
        await queryRunner.query(`CREATE TABLE "batch_learning_settings" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "batch_id" uuid NOT NULL, "access_start_at" TIMESTAMP WITH TIME ZONE, "access_end_at" TIMESTAMP WITH TIME ZONE, "release_mode" "public"."batch_learning_release_mode_enum" NOT NULL DEFAULT 'all_at_once', "status" "public"."batch_learning_status_enum" NOT NULL DEFAULT 'draft', "created_by" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_batch_learning_settings_id" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "batch_lesson_availability" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "batch_id" uuid NOT NULL, "lesson_id" uuid NOT NULL, "release_at" TIMESTAMP WITH TIME ZONE, "is_available" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_batch_lesson_availability_id" PRIMARY KEY ("id"))`);

        // --- Student access and progress ---
        await queryRunner.query(`CREATE TABLE "student_lms_access" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "enrollment_id" uuid NOT NULL, "student_id" uuid NOT NULL, "batch_id" uuid NOT NULL, "status" "public"."student_lms_access_status_enum" NOT NULL DEFAULT 'active', "granted_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "access_until" TIMESTAMP WITH TIME ZONE, "revoked_at" TIMESTAMP WITH TIME ZONE, "revoked_by" uuid, "revocation_reason" text, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_student_lms_access_id" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "lesson_progress" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "student_lms_access_id" uuid NOT NULL, "lesson_id" uuid NOT NULL, "status" "public"."lesson_progress_status_enum" NOT NULL DEFAULT 'not_started', "progress_percent" numeric(5,2) NOT NULL DEFAULT '0.00', "started_at" TIMESTAMP WITH TIME ZONE, "completed_at" TIMESTAMP WITH TIME ZONE, "last_accessed_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_lesson_progress_id" PRIMARY KEY ("id"))`);

        // --- Assignments ---
        await queryRunner.query(`CREATE TABLE "assignments" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "course_id" uuid NOT NULL, "module_id" uuid, "lesson_id" uuid, "title" character varying(200) NOT NULL, "description" text NOT NULL, "instructions" text, "max_score" numeric(8,2) NOT NULL, "allow_resubmission" boolean NOT NULL DEFAULT false, "max_attempts" integer NOT NULL DEFAULT 1, "status" "public"."assignment_status_enum" NOT NULL DEFAULT 'draft', "created_by" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_assignments_id" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "batch_assignment_settings" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "assignment_id" uuid NOT NULL, "batch_id" uuid NOT NULL, "available_from" TIMESTAMP WITH TIME ZONE, "due_at" TIMESTAMP WITH TIME ZONE, "late_submission_allowed" boolean NOT NULL DEFAULT false, "late_penalty_percent" numeric(5,2) NOT NULL DEFAULT '0.00', "is_available" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_batch_assignment_settings_id" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "assignment_submissions" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "assignment_id" uuid NOT NULL, "student_lms_access_id" uuid NOT NULL, "attempt_number" integer NOT NULL, "answer_text" text, "status" "public"."assignment_submission_status_enum" NOT NULL DEFAULT 'draft', "submitted_at" TIMESTAMP WITH TIME ZONE, "score" numeric(8,2), "feedback" text, "graded_by" uuid, "graded_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_assignment_submissions_id" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "assignment_submission_files" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "submission_id" uuid NOT NULL, "storage_key" text NOT NULL, "original_filename" character varying(255) NOT NULL, "mime_type" character varying(150) NOT NULL, "file_size_bytes" bigint NOT NULL, "uploaded_at" TIMESTAMP WITH TIME ZONE NOT NULL, CONSTRAINT "PK_assignment_submission_files_id" PRIMARY KEY ("id"))`);

        // --- Quizzes ---
        await queryRunner.query(`CREATE TABLE "quizzes" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "course_id" uuid NOT NULL, "module_id" uuid, "lesson_id" uuid, "title" character varying(200) NOT NULL, "description" text, "duration_minutes" integer, "total_marks" numeric(8,2) NOT NULL, "pass_marks" numeric(8,2) NOT NULL, "max_attempts" integer NOT NULL DEFAULT 1, "shuffle_questions" boolean NOT NULL DEFAULT false, "show_correct_answers" boolean NOT NULL DEFAULT false, "status" "public"."quiz_status_enum" NOT NULL DEFAULT 'draft', "created_by" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_quizzes_id" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "batch_quiz_settings" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "quiz_id" uuid NOT NULL, "batch_id" uuid NOT NULL, "available_from" TIMESTAMP WITH TIME ZONE, "available_until" TIMESTAMP WITH TIME ZONE, "is_available" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_batch_quiz_settings_id" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "quiz_questions" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "quiz_id" uuid NOT NULL, "question_text" text NOT NULL, "question_type" "public"."quiz_question_type_enum" NOT NULL, "marks" numeric(8,2) NOT NULL, "display_order" integer NOT NULL, "explanation" text, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_quiz_questions_id" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "quiz_question_options" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "question_id" uuid NOT NULL, "option_text" text NOT NULL, "is_correct" boolean NOT NULL DEFAULT false, "display_order" integer NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_quiz_question_options_id" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "quiz_attempts" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "quiz_id" uuid NOT NULL, "student_lms_access_id" uuid NOT NULL, "attempt_number" integer NOT NULL, "status" "public"."quiz_attempt_status_enum" NOT NULL DEFAULT 'in_progress', "started_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "submitted_at" TIMESTAMP WITH TIME ZONE, "score" numeric(8,2), "is_passed" boolean, "graded_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_quiz_attempts_id" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE TABLE "quiz_answers" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "attempt_id" uuid NOT NULL, "question_id" uuid NOT NULL, "answer_text" text, "selected_option_ids" jsonb, "awarded_marks" numeric(8,2), "is_correct" boolean, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_quiz_answers_id" PRIMARY KEY ("id"))`);

        // --- Unique indexes ---
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_learning_modules_course_id_display_order" ON "learning_modules"  ("course_id", "display_order") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_lessons_module_id_display_order" ON "lessons"  ("module_id", "display_order") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_batch_learning_settings_batch_id" ON "batch_learning_settings"  ("batch_id") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_batch_lesson_availability_batch_id_lesson_id" ON "batch_lesson_availability"  ("batch_id", "lesson_id") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_student_lms_access_enrollment_id" ON "student_lms_access"  ("enrollment_id") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_lesson_progress_access_id_lesson_id" ON "lesson_progress"  ("student_lms_access_id", "lesson_id") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_batch_assignment_settings_assignment_id_batch_id" ON "batch_assignment_settings"  ("assignment_id", "batch_id") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_assignment_submissions_assignment_student_attempt" ON "assignment_submissions"  ("assignment_id", "student_lms_access_id", "attempt_number") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_batch_quiz_settings_quiz_id_batch_id" ON "batch_quiz_settings"  ("quiz_id", "batch_id") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_quiz_attempts_quiz_id_student_access_id_attempt_number" ON "quiz_attempts"  ("quiz_id", "student_lms_access_id", "attempt_number") `);
        await queryRunner.query(`CREATE UNIQUE INDEX "UQ_quiz_answers_attempt_id_question_id" ON "quiz_answers"  ("attempt_id", "question_id") `);

        // --- Regular indexes ---
        await queryRunner.query(`CREATE INDEX "IDX_learning_modules_course_id" ON "learning_modules"  ("course_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_learning_modules_status" ON "learning_modules"  ("status") `);
        await queryRunner.query(`CREATE INDEX "IDX_lessons_module_id" ON "lessons"  ("module_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_lessons_status" ON "lessons"  ("status") `);
        await queryRunner.query(`CREATE INDEX "IDX_learning_materials_lesson_id" ON "learning_materials"  ("lesson_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_batch_learning_settings_status" ON "batch_learning_settings"  ("status") `);
        await queryRunner.query(`CREATE INDEX "IDX_batch_lesson_availability_batch_id" ON "batch_lesson_availability"  ("batch_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_batch_lesson_availability_lesson_id" ON "batch_lesson_availability"  ("lesson_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_student_lms_access_student_id" ON "student_lms_access"  ("student_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_student_lms_access_batch_id" ON "student_lms_access"  ("batch_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_student_lms_access_status" ON "student_lms_access"  ("status") `);
        await queryRunner.query(`CREATE INDEX "IDX_lesson_progress_access_id" ON "lesson_progress"  ("student_lms_access_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_lesson_progress_lesson_id" ON "lesson_progress"  ("lesson_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_lesson_progress_status" ON "lesson_progress"  ("status") `);
        await queryRunner.query(`CREATE INDEX "IDX_assignments_course_id" ON "assignments"  ("course_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_assignments_module_id" ON "assignments"  ("module_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_assignments_lesson_id" ON "assignments"  ("lesson_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_assignments_status" ON "assignments"  ("status") `);
        await queryRunner.query(`CREATE INDEX "IDX_batch_assignment_settings_batch_id" ON "batch_assignment_settings"  ("batch_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_assignment_submissions_assignment_id" ON "assignment_submissions"  ("assignment_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_assignment_submissions_status" ON "assignment_submissions"  ("status") `);
        await queryRunner.query(`CREATE INDEX "IDX_assignment_submissions_student_id" ON "assignment_submissions"  ("student_lms_access_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_assignment_submissions_submitted_at" ON "assignment_submissions"  ("submitted_at") `);
        await queryRunner.query(`CREATE INDEX "IDX_assignment_submission_files_submission_id" ON "assignment_submission_files"  ("submission_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_quizzes_course_id" ON "quizzes"  ("course_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_quizzes_module_id" ON "quizzes"  ("module_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_quizzes_lesson_id" ON "quizzes"  ("lesson_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_quizzes_status" ON "quizzes"  ("status") `);
        await queryRunner.query(`CREATE INDEX "IDX_batch_quiz_settings_batch_id" ON "batch_quiz_settings"  ("batch_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_quiz_questions_quiz_id" ON "quiz_questions"  ("quiz_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_quiz_question_options_question_id" ON "quiz_question_options"  ("question_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_quiz_attempts_quiz_id" ON "quiz_attempts"  ("quiz_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_quiz_attempts_student_access_id" ON "quiz_attempts"  ("student_lms_access_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_quiz_attempts_status" ON "quiz_attempts"  ("status") `);
        await queryRunner.query(`CREATE INDEX "IDX_quiz_answers_attempt_id" ON "quiz_answers"  ("attempt_id") `);

        // --- Foreign keys ---
        await queryRunner.query(`ALTER TABLE "learning_modules" ADD CONSTRAINT "FK_learning_modules_course_id" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "learning_modules" ADD CONSTRAINT "FK_learning_modules_created_by" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "learning_modules" ADD CONSTRAINT "FK_learning_modules_updated_by" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);

        await queryRunner.query(`ALTER TABLE "lessons" ADD CONSTRAINT "FK_lessons_module_id" FOREIGN KEY ("module_id") REFERENCES "learning_modules"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "lessons" ADD CONSTRAINT "FK_lessons_created_by" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "lessons" ADD CONSTRAINT "FK_lessons_updated_by" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);

        await queryRunner.query(`ALTER TABLE "learning_materials" ADD CONSTRAINT "FK_learning_materials_lesson_id" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "learning_materials" ADD CONSTRAINT "FK_learning_materials_created_by" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);

        await queryRunner.query(`ALTER TABLE "batch_learning_settings" ADD CONSTRAINT "FK_batch_learning_settings_batch_id" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "batch_learning_settings" ADD CONSTRAINT "FK_batch_learning_settings_created_by" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);

        await queryRunner.query(`ALTER TABLE "batch_lesson_availability" ADD CONSTRAINT "FK_batch_lesson_availability_batch_id" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "batch_lesson_availability" ADD CONSTRAINT "FK_batch_lesson_availability_lesson_id" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);

        await queryRunner.query(`ALTER TABLE "student_lms_access" ADD CONSTRAINT "FK_student_lms_access_enrollment_id" FOREIGN KEY ("enrollment_id") REFERENCES "enrollments"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "student_lms_access" ADD CONSTRAINT "FK_student_lms_access_student_id" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "student_lms_access" ADD CONSTRAINT "FK_student_lms_access_batch_id" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "student_lms_access" ADD CONSTRAINT "FK_student_lms_access_revoked_by" FOREIGN KEY ("revoked_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);

        await queryRunner.query(`ALTER TABLE "lesson_progress" ADD CONSTRAINT "FK_lesson_progress_access_id" FOREIGN KEY ("student_lms_access_id") REFERENCES "student_lms_access"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "lesson_progress" ADD CONSTRAINT "FK_lesson_progress_lesson_id" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);

        await queryRunner.query(`ALTER TABLE "assignments" ADD CONSTRAINT "FK_assignments_course_id" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "assignments" ADD CONSTRAINT "FK_assignments_module_id" FOREIGN KEY ("module_id") REFERENCES "learning_modules"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "assignments" ADD CONSTRAINT "FK_assignments_lesson_id" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "assignments" ADD CONSTRAINT "FK_assignments_created_by" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);

        await queryRunner.query(`ALTER TABLE "batch_assignment_settings" ADD CONSTRAINT "FK_batch_assignment_settings_assignment_id" FOREIGN KEY ("assignment_id") REFERENCES "assignments"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "batch_assignment_settings" ADD CONSTRAINT "FK_batch_assignment_settings_batch_id" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);

        await queryRunner.query(`ALTER TABLE "assignment_submissions" ADD CONSTRAINT "FK_assignment_submissions_assignment_id" FOREIGN KEY ("assignment_id") REFERENCES "assignments"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "assignment_submissions" ADD CONSTRAINT "FK_assignment_submissions_access_id" FOREIGN KEY ("student_lms_access_id") REFERENCES "student_lms_access"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "assignment_submissions" ADD CONSTRAINT "FK_assignment_submissions_graded_by" FOREIGN KEY ("graded_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);

        await queryRunner.query(`ALTER TABLE "assignment_submission_files" ADD CONSTRAINT "FK_assignment_submission_files_submission_id" FOREIGN KEY ("submission_id") REFERENCES "assignment_submissions"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);

        await queryRunner.query(`ALTER TABLE "quizzes" ADD CONSTRAINT "FK_quizzes_course_id" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "quizzes" ADD CONSTRAINT "FK_quizzes_module_id" FOREIGN KEY ("module_id") REFERENCES "learning_modules"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "quizzes" ADD CONSTRAINT "FK_quizzes_lesson_id" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "quizzes" ADD CONSTRAINT "FK_quizzes_created_by" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);

        await queryRunner.query(`ALTER TABLE "batch_quiz_settings" ADD CONSTRAINT "FK_batch_quiz_settings_quiz_id" FOREIGN KEY ("quiz_id") REFERENCES "quizzes"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "batch_quiz_settings" ADD CONSTRAINT "FK_batch_quiz_settings_batch_id" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);

        await queryRunner.query(`ALTER TABLE "quiz_questions" ADD CONSTRAINT "FK_quiz_questions_quiz_id" FOREIGN KEY ("quiz_id") REFERENCES "quizzes"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);

        await queryRunner.query(`ALTER TABLE "quiz_question_options" ADD CONSTRAINT "FK_quiz_question_options_question_id" FOREIGN KEY ("question_id") REFERENCES "quiz_questions"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);

        await queryRunner.query(`ALTER TABLE "quiz_attempts" ADD CONSTRAINT "FK_quiz_attempts_quiz_id" FOREIGN KEY ("quiz_id") REFERENCES "quizzes"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "quiz_attempts" ADD CONSTRAINT "FK_quiz_attempts_access_id" FOREIGN KEY ("student_lms_access_id") REFERENCES "student_lms_access"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);

        await queryRunner.query(`ALTER TABLE "quiz_answers" ADD CONSTRAINT "FK_quiz_answers_attempt_id" FOREIGN KEY ("attempt_id") REFERENCES "quiz_attempts"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
        await queryRunner.query(`ALTER TABLE "quiz_answers" ADD CONSTRAINT "FK_quiz_answers_question_id" FOREIGN KEY ("question_id") REFERENCES "quiz_questions"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`);

        // --- Check constraints ---
        await queryRunner.query(`ALTER TABLE "lesson_progress" ADD CONSTRAINT "chk_lesson_progress_percent" CHECK ("progress_percent" >= 0 AND "progress_percent" <= 100)`);
        await queryRunner.query(`ALTER TABLE "assignment_submissions" ADD CONSTRAINT "chk_assignment_score" CHECK ("score" IS NULL OR "score" >= 0)`);
        await queryRunner.query(`ALTER TABLE "assignment_submissions" ADD CONSTRAINT "chk_assignment_attempt" CHECK ("attempt_number" >= 1)`);
        await queryRunner.query(`ALTER TABLE "quiz_attempts" ADD CONSTRAINT "chk_quiz_attempt_number" CHECK ("attempt_number" >= 1)`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        // --- Check constraints ---
        await queryRunner.query(`ALTER TABLE "quiz_attempts" DROP CONSTRAINT "chk_quiz_attempt_number"`);
        await queryRunner.query(`ALTER TABLE "assignment_submissions" DROP CONSTRAINT "chk_assignment_attempt"`);
        await queryRunner.query(`ALTER TABLE "assignment_submissions" DROP CONSTRAINT "chk_assignment_score"`);
        await queryRunner.query(`ALTER TABLE "lesson_progress" DROP CONSTRAINT "chk_lesson_progress_percent"`);

        // --- Foreign keys (reverse order of creation) ---
        await queryRunner.query(`ALTER TABLE "quiz_answers" DROP CONSTRAINT "FK_quiz_answers_question_id"`);
        await queryRunner.query(`ALTER TABLE "quiz_answers" DROP CONSTRAINT "FK_quiz_answers_attempt_id"`);
        await queryRunner.query(`ALTER TABLE "quiz_attempts" DROP CONSTRAINT "FK_quiz_attempts_access_id"`);
        await queryRunner.query(`ALTER TABLE "quiz_attempts" DROP CONSTRAINT "FK_quiz_attempts_quiz_id"`);
        await queryRunner.query(`ALTER TABLE "quiz_question_options" DROP CONSTRAINT "FK_quiz_question_options_question_id"`);
        await queryRunner.query(`ALTER TABLE "quiz_questions" DROP CONSTRAINT "FK_quiz_questions_quiz_id"`);
        await queryRunner.query(`ALTER TABLE "batch_quiz_settings" DROP CONSTRAINT "FK_batch_quiz_settings_batch_id"`);
        await queryRunner.query(`ALTER TABLE "batch_quiz_settings" DROP CONSTRAINT "FK_batch_quiz_settings_quiz_id"`);
        await queryRunner.query(`ALTER TABLE "quizzes" DROP CONSTRAINT "FK_quizzes_created_by"`);
        await queryRunner.query(`ALTER TABLE "quizzes" DROP CONSTRAINT "FK_quizzes_lesson_id"`);
        await queryRunner.query(`ALTER TABLE "quizzes" DROP CONSTRAINT "FK_quizzes_module_id"`);
        await queryRunner.query(`ALTER TABLE "quizzes" DROP CONSTRAINT "FK_quizzes_course_id"`);
        await queryRunner.query(`ALTER TABLE "assignment_submission_files" DROP CONSTRAINT "FK_assignment_submission_files_submission_id"`);
        await queryRunner.query(`ALTER TABLE "assignment_submissions" DROP CONSTRAINT "FK_assignment_submissions_graded_by"`);
        await queryRunner.query(`ALTER TABLE "assignment_submissions" DROP CONSTRAINT "FK_assignment_submissions_access_id"`);
        await queryRunner.query(`ALTER TABLE "assignment_submissions" DROP CONSTRAINT "FK_assignment_submissions_assignment_id"`);
        await queryRunner.query(`ALTER TABLE "batch_assignment_settings" DROP CONSTRAINT "FK_batch_assignment_settings_batch_id"`);
        await queryRunner.query(`ALTER TABLE "batch_assignment_settings" DROP CONSTRAINT "FK_batch_assignment_settings_assignment_id"`);
        await queryRunner.query(`ALTER TABLE "assignments" DROP CONSTRAINT "FK_assignments_created_by"`);
        await queryRunner.query(`ALTER TABLE "assignments" DROP CONSTRAINT "FK_assignments_lesson_id"`);
        await queryRunner.query(`ALTER TABLE "assignments" DROP CONSTRAINT "FK_assignments_module_id"`);
        await queryRunner.query(`ALTER TABLE "assignments" DROP CONSTRAINT "FK_assignments_course_id"`);
        await queryRunner.query(`ALTER TABLE "lesson_progress" DROP CONSTRAINT "FK_lesson_progress_lesson_id"`);
        await queryRunner.query(`ALTER TABLE "lesson_progress" DROP CONSTRAINT "FK_lesson_progress_access_id"`);
        await queryRunner.query(`ALTER TABLE "student_lms_access" DROP CONSTRAINT "FK_student_lms_access_revoked_by"`);
        await queryRunner.query(`ALTER TABLE "student_lms_access" DROP CONSTRAINT "FK_student_lms_access_batch_id"`);
        await queryRunner.query(`ALTER TABLE "student_lms_access" DROP CONSTRAINT "FK_student_lms_access_student_id"`);
        await queryRunner.query(`ALTER TABLE "student_lms_access" DROP CONSTRAINT "FK_student_lms_access_enrollment_id"`);
        await queryRunner.query(`ALTER TABLE "batch_lesson_availability" DROP CONSTRAINT "FK_batch_lesson_availability_lesson_id"`);
        await queryRunner.query(`ALTER TABLE "batch_lesson_availability" DROP CONSTRAINT "FK_batch_lesson_availability_batch_id"`);
        await queryRunner.query(`ALTER TABLE "batch_learning_settings" DROP CONSTRAINT "FK_batch_learning_settings_created_by"`);
        await queryRunner.query(`ALTER TABLE "batch_learning_settings" DROP CONSTRAINT "FK_batch_learning_settings_batch_id"`);
        await queryRunner.query(`ALTER TABLE "learning_materials" DROP CONSTRAINT "FK_learning_materials_created_by"`);
        await queryRunner.query(`ALTER TABLE "learning_materials" DROP CONSTRAINT "FK_learning_materials_lesson_id"`);
        await queryRunner.query(`ALTER TABLE "lessons" DROP CONSTRAINT "FK_lessons_updated_by"`);
        await queryRunner.query(`ALTER TABLE "lessons" DROP CONSTRAINT "FK_lessons_created_by"`);
        await queryRunner.query(`ALTER TABLE "lessons" DROP CONSTRAINT "FK_lessons_module_id"`);
        await queryRunner.query(`ALTER TABLE "learning_modules" DROP CONSTRAINT "FK_learning_modules_updated_by"`);
        await queryRunner.query(`ALTER TABLE "learning_modules" DROP CONSTRAINT "FK_learning_modules_created_by"`);
        await queryRunner.query(`ALTER TABLE "learning_modules" DROP CONSTRAINT "FK_learning_modules_course_id"`);

        // --- Indexes (reverse order) ---
        await queryRunner.query(`DROP INDEX "public"."IDX_quiz_answers_attempt_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_quiz_attempts_status"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_quiz_attempts_student_access_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_quiz_attempts_quiz_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_quiz_question_options_question_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_quiz_questions_quiz_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_batch_quiz_settings_batch_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_quizzes_status"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_quizzes_lesson_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_quizzes_module_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_quizzes_course_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_assignment_submission_files_submission_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_assignment_submissions_submitted_at"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_assignment_submissions_student_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_assignment_submissions_status"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_assignment_submissions_assignment_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_batch_assignment_settings_batch_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_assignments_status"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_assignments_lesson_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_assignments_module_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_assignments_course_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_lesson_progress_status"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_lesson_progress_lesson_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_lesson_progress_access_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_student_lms_access_status"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_student_lms_access_batch_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_student_lms_access_student_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_batch_lesson_availability_lesson_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_batch_lesson_availability_batch_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_batch_learning_settings_status"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_learning_materials_lesson_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_lessons_status"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_lessons_module_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_learning_modules_status"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_learning_modules_course_id"`);

        // --- Unique indexes ---
        await queryRunner.query(`DROP INDEX "public"."UQ_quiz_answers_attempt_id_question_id"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_quiz_attempts_quiz_id_student_access_id_attempt_number"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_batch_quiz_settings_quiz_id_batch_id"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_assignment_submissions_assignment_student_attempt"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_batch_assignment_settings_assignment_id_batch_id"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_lesson_progress_access_id_lesson_id"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_student_lms_access_enrollment_id"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_batch_lesson_availability_batch_id_lesson_id"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_batch_learning_settings_batch_id"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_lessons_module_id_display_order"`);
        await queryRunner.query(`DROP INDEX "public"."UQ_learning_modules_course_id_display_order"`);

        // --- Tables (reverse order) ---
        await queryRunner.query(`DROP TABLE "quiz_answers"`);
        await queryRunner.query(`DROP TABLE "quiz_attempts"`);
        await queryRunner.query(`DROP TABLE "quiz_question_options"`);
        await queryRunner.query(`DROP TABLE "quiz_questions"`);
        await queryRunner.query(`DROP TABLE "batch_quiz_settings"`);
        await queryRunner.query(`DROP TABLE "quizzes"`);
        await queryRunner.query(`DROP TABLE "assignment_submission_files"`);
        await queryRunner.query(`DROP TABLE "assignment_submissions"`);
        await queryRunner.query(`DROP TABLE "batch_assignment_settings"`);
        await queryRunner.query(`DROP TABLE "assignments"`);
        await queryRunner.query(`DROP TABLE "lesson_progress"`);
        await queryRunner.query(`DROP TABLE "student_lms_access"`);
        await queryRunner.query(`DROP TABLE "batch_lesson_availability"`);
        await queryRunner.query(`DROP TABLE "batch_learning_settings"`);
        await queryRunner.query(`DROP TABLE "learning_materials"`);
        await queryRunner.query(`DROP TABLE "lessons"`);
        await queryRunner.query(`DROP TABLE "learning_modules"`);

        // --- Enums (reverse order) ---
        await queryRunner.query(`DROP TYPE "public"."quiz_attempt_status_enum"`);
        await queryRunner.query(`DROP TYPE "public"."quiz_question_type_enum"`);
        await queryRunner.query(`DROP TYPE "public"."quiz_status_enum"`);
        await queryRunner.query(`DROP TYPE "public"."assignment_submission_status_enum"`);
        await queryRunner.query(`DROP TYPE "public"."assignment_status_enum"`);
        await queryRunner.query(`DROP TYPE "public"."lesson_progress_status_enum"`);
        await queryRunner.query(`DROP TYPE "public"."student_lms_access_status_enum"`);
        await queryRunner.query(`DROP TYPE "public"."batch_learning_status_enum"`);
        await queryRunner.query(`DROP TYPE "public"."batch_learning_release_mode_enum"`);
        await queryRunner.query(`DROP TYPE "public"."learning_material_type_enum"`);
        await queryRunner.query(`DROP TYPE "public"."lesson_status_enum"`);
        await queryRunner.query(`DROP TYPE "public"."lesson_type_enum"`);
        await queryRunner.query(`DROP TYPE "public"."learning_module_status_enum"`);
    }

}
