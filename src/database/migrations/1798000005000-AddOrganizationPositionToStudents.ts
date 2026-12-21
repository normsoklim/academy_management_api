import { MigrationInterface, QueryRunner } from "typeorm";

export class AddOrganizationPositionToStudents1798000005000
  implements MigrationInterface
{
  name = 'AddOrganizationPositionToStudents1798000005000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "students" ADD "organization" character varying(200)`,
    );
    await queryRunner.query(
      `ALTER TABLE "students" ADD "position" character varying(200)`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_students_organization" ON "students"  ("organization") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_students_position" ON "students"  ("position") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_students_position"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_students_organization"`,
    );
    await queryRunner.query(
      `ALTER TABLE "students" DROP COLUMN "position"`,
    );
    await queryRunner.query(
      `ALTER TABLE "students" DROP COLUMN "organization"`,
    );
  }

}
