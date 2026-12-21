import { MigrationInterface, QueryRunner } from "typeorm";

export class AddPublicReferenceToEnrollments1798000006000
  implements MigrationInterface
{
  name = 'AddPublicReferenceToEnrollments1798000006000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "enrollments" ADD "public_reference" character varying(100)`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_enrollments_public_reference" ON "enrollments"  ("public_reference") WHERE "public_reference" IS NOT NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_enrollments_public_reference" ON "enrollments"  ("public_reference") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_enrollments_public_reference"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."UQ_enrollments_public_reference"`,
    );
    await queryRunner.query(
      `ALTER TABLE "enrollments" DROP COLUMN "public_reference"`,
    );
  }

}
