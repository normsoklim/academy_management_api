import { MigrationInterface, QueryRunner } from "typeorm";

export class AddPublicGuestEnrollmentSupport1798000007000
  implements MigrationInterface
{
  name = 'AddPublicGuestEnrollmentSupport1798000007000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Create enum type for student registration source
    await queryRunner.query(
      `CREATE TYPE "public"."students_registration_source_enum" AS ENUM('PUBLIC', 'ADMIN', 'IMPORT')`,
    );

    // Add registration_source and is_guest columns to students
    await queryRunner.query(
      `ALTER TABLE "students" ADD "registration_source" "public"."students_registration_source_enum" NOT NULL DEFAULT 'ADMIN'`,
    );
    await queryRunner.query(
      `ALTER TABLE "students" ADD "is_guest" boolean NOT NULL DEFAULT false`,
    );

    // Create enum type for enrollment source
    await queryRunner.query(
      `CREATE TYPE "public"."enrollments_source_enum" AS ENUM('ADMIN', 'STUDENT_PORTAL', 'PUBLIC_GUEST')`,
    );

    // Add source column to enrollments
    await queryRunner.query(
      `ALTER TABLE "enrollments" ADD "source" "public"."enrollments_source_enum" NOT NULL DEFAULT 'ADMIN'`,
    );

    // Add is_publicly_available column to batches
    await queryRunner.query(
      `ALTER TABLE "batches" ADD "is_publicly_available" boolean NOT NULL DEFAULT true`,
    );

    // Indexes for new queryable columns
    await queryRunner.query(
      `CREATE INDEX "IDX_students_registration_source" ON "students"  ("registration_source") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_students_is_guest" ON "students"  ("is_guest") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_enrollments_source" ON "enrollments"  ("source") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_batches_is_publicly_available" ON "batches"  ("is_publicly_available") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_batches_is_publicly_available"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_enrollments_source"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_students_is_guest"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_students_registration_source"`,
    );
    await queryRunner.query(
      `ALTER TABLE "batches" DROP COLUMN "is_publicly_available"`,
    );
    await queryRunner.query(
      `ALTER TABLE "enrollments" DROP COLUMN "source"`,
    );
    await queryRunner.query(
      `DROP TYPE "public"."enrollments_source_enum"`,
    );
    await queryRunner.query(
      `ALTER TABLE "students" DROP COLUMN "is_guest"`,
    );
    await queryRunner.query(
      `ALTER TABLE "students" DROP COLUMN "registration_source"`,
    );
    await queryRunner.query(
      `DROP TYPE "public"."students_registration_source_enum"`,
    );
  }
}
