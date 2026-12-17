import { MigrationInterface, QueryRunner } from "typeorm";

export class AddRolePermissionDataScope1797472806057 implements MigrationInterface {
    name = 'AddRolePermissionDataScope1797472806057'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TYPE "public"."role_permissions_data_scope_enum" AS ENUM('own', 'assigned', 'all')`);
        await queryRunner.query(`ALTER TABLE "role_permissions" ADD "dataScope" "public"."role_permissions_data_scope_enum" NOT NULL DEFAULT 'own'`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "role_permissions" DROP COLUMN "dataScope"`);
        await queryRunner.query(`DROP TYPE "public"."role_permissions_data_scope_enum"`);
    }

}
