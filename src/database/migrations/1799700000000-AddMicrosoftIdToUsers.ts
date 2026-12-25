import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddMicrosoftIdToUsers1799700000000
  implements MigrationInterface
{
  name = 'AddMicrosoftIdToUsers1799700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "users" ADD "microsoftId" character varying(255)`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_users_microsoft_id" ON "users" ("microsoftId")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."UQ_users_microsoft_id"`,
    );
    await queryRunner.query(`ALTER TABLE "users" DROP COLUMN "microsoftId"`);
  }
}
