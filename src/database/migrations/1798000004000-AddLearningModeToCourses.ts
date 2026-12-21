import { MigrationInterface, QueryRunner } from "typeorm";

export class AddLearningModeToCourses1798000004000
  implements MigrationInterface
{
  name = 'AddLearningModeToCourses1798000004000'

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."courses_learning_mode_enum" AS ENUM('online', 'in_person', 'hybrid')`,
    );
    await queryRunner.query(
      `ALTER TABLE "courses" ADD "learning_mode" "public"."courses_learning_mode_enum"`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_courses_learning_mode" ON "courses"  ("learning_mode") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_courses_learning_mode"`,
    );
    await queryRunner.query(
      `ALTER TABLE "courses" DROP COLUMN "learning_mode"`,
    );
    await queryRunner.query(
      `DROP TYPE "public"."courses_learning_mode_enum"`,
    );
  }

}
