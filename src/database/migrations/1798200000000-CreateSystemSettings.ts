import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateSystemSettings1798200000000
  implements MigrationInterface
{
  name = 'CreateSystemSettings1798200000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "system_settings" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "category" character varying(50) NOT NULL,
        "setting_key" character varying(150) NOT NULL,
        "setting_value" jsonb,
        "value_type" character varying(20) NOT NULL,
        "description" text,
        "is_public" boolean NOT NULL DEFAULT FALSE,
        "is_active" boolean NOT NULL DEFAULT TRUE,
        "created_by" uuid,
        "updated_by" uuid,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_system_settings_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_system_settings_setting_key" UNIQUE ("setting_key"),
        CONSTRAINT "FK_system_settings_created_by" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION,
        CONSTRAINT "FK_system_settings_updated_by" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION,
        CONSTRAINT "CHK_system_settings_category" CHECK ("category" IN ('GENERAL', 'ACADEMIC', 'SYSTEM', 'SECURITY', 'NOTIFICATION', 'EMAIL', 'PAYMENT', 'STORAGE', 'INTEGRATION', 'MAINTENANCE', 'FEATURE', 'BACKUP')),
        CONSTRAINT "CHK_system_settings_value_type" CHECK ("value_type" IN ('STRING', 'NUMBER', 'BOOLEAN', 'OBJECT', 'ARRAY')),
        CONSTRAINT "CHK_system_settings_value" CHECK (
          "setting_value" IS NULL
          OR
          CASE "value_type"
            WHEN 'STRING' THEN jsonb_typeof("setting_value") = 'string'
            WHEN 'NUMBER' THEN jsonb_typeof("setting_value") = 'number'
            WHEN 'BOOLEAN' THEN jsonb_typeof("setting_value") = 'boolean'
            WHEN 'OBJECT' THEN jsonb_typeof("setting_value") = 'object'
            WHEN 'ARRAY' THEN jsonb_typeof("setting_value") = 'array'
            ELSE FALSE
          END
        )
      )
    `);

    await queryRunner.query(
      `CREATE INDEX "IDX_system_settings_category" ON "system_settings" ("category")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_system_settings_active" ON "system_settings" ("is_active")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_system_settings_deleted_at" ON "system_settings" ("deleted_at")`,
    );

    await queryRunner.query(`
      CREATE TABLE "system_setting_histories" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "setting_id" uuid NOT NULL,
        "action_type" character varying(20) NOT NULL,
        "old_value" jsonb,
        "new_value" jsonb,
        "changed_by" uuid,
        "change_reason" text,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_system_setting_histories_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_system_setting_histories_setting" FOREIGN KEY ("setting_id") REFERENCES "system_settings"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT "FK_system_setting_histories_changed_by" FOREIGN KEY ("changed_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION,
        CONSTRAINT "CHK_system_setting_histories_action" CHECK ("action_type" IN ('CREATE', 'UPDATE', 'DEACTIVATE', 'ACTIVATE'))
      )
    `);

    await queryRunner.query(
      `CREATE INDEX "IDX_setting_history_setting_created" ON "system_setting_histories" ("setting_id", "created_at" DESC)`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_setting_history_changed_by" ON "system_setting_histories" ("changed_by")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_setting_history_created_at" ON "system_setting_histories" ("created_at" DESC)`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_setting_history_created_at"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_setting_history_changed_by"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_setting_history_setting_created"`,
    );
    await queryRunner.query(
      `ALTER TABLE "system_setting_histories" DROP CONSTRAINT "FK_system_setting_histories_changed_by"`,
    );
    await queryRunner.query(
      `ALTER TABLE "system_setting_histories" DROP CONSTRAINT "FK_system_setting_histories_setting"`,
    );
    await queryRunner.query(`DROP TABLE "system_setting_histories"`);

    await queryRunner.query(
      `DROP INDEX "public"."IDX_system_settings_deleted_at"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_system_settings_active"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_system_settings_category"`,
    );
    await queryRunner.query(
      `ALTER TABLE "system_settings" DROP CONSTRAINT "FK_system_settings_updated_by"`,
    );
    await queryRunner.query(
      `ALTER TABLE "system_settings" DROP CONSTRAINT "FK_system_settings_created_by"`,
    );
    await queryRunner.query(`DROP TABLE "system_settings"`);
  }
}
