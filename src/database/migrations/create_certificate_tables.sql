-- Drop existing certificate tables (recreate with uppercase enums and new columns)
DROP TABLE IF EXISTS "certificate_status_histories";
DROP TABLE IF EXISTS "certificates";
DROP TABLE IF EXISTS "certificate_templates";
DROP TYPE IF EXISTS "public"."certificate_status_enum";
DROP TYPE IF EXISTS "public"."certificate_type_enum";
DROP SEQUENCE IF EXISTS "public"."certificate_number_seq";

-- Create certificate enums (uppercase values per Step 9.12.1)
CREATE TYPE "public"."certificate_type_enum" AS ENUM('COURSE_COMPLETION', 'TRAINING_COMPLETION', 'PARTICIPATION', 'ACHIEVEMENT');
CREATE TYPE "public"."certificate_status_enum" AS ENUM('ISSUED', 'REVOKED');

-- Create sequence for certificate numbers
CREATE SEQUENCE "public"."certificate_number_seq" START WITH 1 INCREMENT BY 1;

-- Create certificate_templates table
CREATE TABLE "certificate_templates" (
    "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
    "code" character varying(100) NOT NULL,
    "name" character varying(150) NOT NULL,
    "description" text,
    "certificate_type" "public"."certificate_type_enum" NOT NULL,
    "title" character varying(200) NOT NULL,
    "body_template" text,
    "layout_config" jsonb,
    "version" integer NOT NULL DEFAULT 1,
    "is_default" boolean NOT NULL DEFAULT false,
    "is_active" boolean NOT NULL DEFAULT true,
    "created_by" uuid,
    "updated_by" uuid,
    "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    "deleted_at" TIMESTAMP WITH TIME ZONE,
    CONSTRAINT "PK_certificate_templates" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "UQ_certificate_templates_code" ON "certificate_templates" ("code");
CREATE INDEX "IDX_certificate_templates_type" ON "certificate_templates" ("certificate_type");
CREATE INDEX "IDX_certificate_templates_is_default" ON "certificate_templates" ("is_default");
CREATE INDEX "IDX_certificate_templates_is_active" ON "certificate_templates" ("is_active");

-- Create certificates table
CREATE TABLE "certificates" (
    "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
    "certificate_number" character varying(50) NOT NULL,
    "verification_code" character varying(100) NOT NULL,
    "student_id" uuid NOT NULL,
    "enrollment_id" uuid NOT NULL,
    "course_id" uuid NOT NULL,
    "batch_id" uuid,
    "template_id" uuid NOT NULL,
    "template_version" integer NOT NULL DEFAULT 1,
    "template_snapshot" jsonb,
    "certificate_type" "public"."certificate_type_enum" NOT NULL,
    "student_name_snapshot" character varying(200) NOT NULL,
    "course_title_snapshot" character varying(200) NOT NULL,
    "batch_code_snapshot" character varying(100),
    "completion_date" DATE NOT NULL,
    "issued_at" TIMESTAMP WITH TIME ZONE NOT NULL,
    "issued_by" uuid,
    "status" "public"."certificate_status_enum" NOT NULL DEFAULT 'ISSUED',
    "pdf_url" text,
    "expires_at" TIMESTAMP WITH TIME ZONE,
    "revoked_at" TIMESTAMP WITH TIME ZONE,
    "revoked_by" uuid,
    "revocation_reason" text,
    "created_by" uuid,
    "updated_by" uuid,
    "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    "deleted_at" TIMESTAMP WITH TIME ZONE,
    CONSTRAINT "PK_certificates" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "UQ_certificates_certificate_number" ON "certificates" ("certificate_number");
CREATE UNIQUE INDEX "UQ_certificates_verification_code" ON "certificates" ("verification_code");
CREATE UNIQUE INDEX "UQ_certificates_enrollment_id" ON "certificates" ("enrollment_id") WHERE "deleted_at" IS NULL;
CREATE INDEX "IDX_certificates_student_id" ON "certificates" ("student_id");
CREATE INDEX "IDX_certificates_course_id" ON "certificates" ("course_id");
CREATE INDEX "IDX_certificates_batch_id" ON "certificates" ("batch_id");
CREATE INDEX "IDX_certificates_enrollment_id" ON "certificates" ("enrollment_id");
CREATE INDEX "IDX_certificates_status" ON "certificates" ("status");
CREATE INDEX "IDX_certificates_issued_at" ON "certificates" ("issued_at");
CREATE INDEX "IDX_certificates_template_id" ON "certificates" ("template_id");

-- Create certificate_status_histories table
CREATE TABLE "certificate_status_histories" (
    "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
    "certificate_id" uuid NOT NULL,
    "old_status" "public"."certificate_status_enum",
    "new_status" "public"."certificate_status_enum" NOT NULL,
    "reason" text,
    "changed_by" uuid,
    "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT "PK_certificate_status_histories" PRIMARY KEY ("id")
);

CREATE INDEX "IDX_certificate_status_histories_certificate_id" ON "certificate_status_histories" ("certificate_id");
CREATE INDEX "IDX_certificate_status_histories_created_at" ON "certificate_status_histories" ("created_at");

-- Foreign keys for certificate_templates
ALTER TABLE "certificate_templates" ADD CONSTRAINT "FK_certificate_templates_created_by" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION;
ALTER TABLE "certificate_templates" ADD CONSTRAINT "FK_certificate_templates_updated_by" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- Foreign keys for certificates
ALTER TABLE "certificates" ADD CONSTRAINT "FK_certificates_student_id" FOREIGN KEY ("student_id") REFERENCES "students"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "certificates" ADD CONSTRAINT "FK_certificates_enrollment_id" FOREIGN KEY ("enrollment_id") REFERENCES "enrollments"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "certificates" ADD CONSTRAINT "FK_certificates_course_id" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "certificates" ADD CONSTRAINT "FK_certificates_batch_id" FOREIGN KEY ("batch_id") REFERENCES "batches"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "certificates" ADD CONSTRAINT "FK_certificates_template_id" FOREIGN KEY ("template_id") REFERENCES "certificate_templates"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "certificates" ADD CONSTRAINT "FK_certificates_issued_by" FOREIGN KEY ("issued_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION;
ALTER TABLE "certificates" ADD CONSTRAINT "FK_certificates_revoked_by" FOREIGN KEY ("revoked_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION;
ALTER TABLE "certificates" ADD CONSTRAINT "FK_certificates_created_by" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION;
ALTER TABLE "certificates" ADD CONSTRAINT "FK_certificates_updated_by" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION;

-- Foreign keys for certificate_status_histories
ALTER TABLE "certificate_status_histories" ADD CONSTRAINT "FK_certificate_status_histories_certificate_id" FOREIGN KEY ("certificate_id") REFERENCES "certificates"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
ALTER TABLE "certificate_status_histories" ADD CONSTRAINT "FK_certificate_status_histories_changed_by" FOREIGN KEY ("changed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION;
