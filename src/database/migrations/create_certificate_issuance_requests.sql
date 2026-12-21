-- Create certificate issuance request status enum
CREATE TYPE "public"."certificate_issuance_request_status_enum" AS ENUM('PENDING', 'APPROVED', 'REJECTED', 'ISSUED');

-- Create certificate_issuance_requests table
CREATE TABLE "certificate_issuance_requests" (
    "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
    "enrollment_id" uuid NOT NULL,
    "certificate_type" "public"."certificate_type_enum" NOT NULL,
    "status" "public"."certificate_issuance_request_status_enum" NOT NULL DEFAULT 'PENDING',
    "requested_by" uuid NOT NULL,
    "requested_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    "reviewed_by" uuid,
    "reviewed_at" TIMESTAMP WITH TIME ZONE,
    "rejection_reason" text,
    "certificate_id" uuid,
    "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    CONSTRAINT "PK_certificate_issuance_requests" PRIMARY KEY ("id")
);

-- Partial unique index: only one pending request per enrollment
CREATE UNIQUE INDEX "UQ_certificate_issuance_requests_pending_enrollment"
ON "certificate_issuance_requests" ("enrollment_id")
WHERE "status" = 'PENDING';

CREATE INDEX "IDX_certificate_issuance_requests_enrollment_id" ON "certificate_issuance_requests" ("enrollment_id");
CREATE INDEX "IDX_certificate_issuance_requests_status" ON "certificate_issuance_requests" ("status");
CREATE INDEX "IDX_certificate_issuance_requests_requested_by" ON "certificate_issuance_requests" ("requested_by");
CREATE INDEX "IDX_certificate_issuance_requests_reviewed_by" ON "certificate_issuance_requests" ("reviewed_by");

-- Foreign keys
ALTER TABLE "certificate_issuance_requests" ADD CONSTRAINT "FK_certificate_issuance_requests_enrollment_id" FOREIGN KEY ("enrollment_id") REFERENCES "enrollments"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "certificate_issuance_requests" ADD CONSTRAINT "FK_certificate_issuance_requests_requested_by" FOREIGN KEY ("requested_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION;
ALTER TABLE "certificate_issuance_requests" ADD CONSTRAINT "FK_certificate_issuance_requests_reviewed_by" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION;
ALTER TABLE "certificate_issuance_requests" ADD CONSTRAINT "FK_certificate_issuance_requests_certificate_id" FOREIGN KEY ("certificate_id") REFERENCES "certificates"("id") ON DELETE SET NULL ON UPDATE NO ACTION;
