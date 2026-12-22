import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateNotificationTables1798400000000 implements MigrationInterface {
    name = 'CreateNotificationTables1798400000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // --- Enums ---
        await queryRunner.query(`CREATE TYPE "public"."notification_type_enum" AS ENUM('system', 'lms')`);
        await queryRunner.query(`CREATE TYPE "public"."notification_channel_enum" AS ENUM('in_app', 'email')`);
        await queryRunner.query(`CREATE TYPE "public"."notification_status_enum" AS ENUM('pending', 'sent', 'failed', 'read')`);
        await queryRunner.query(`CREATE TYPE "public"."notification_priority_enum" AS ENUM('low', 'normal', 'high')`);
        await queryRunner.query(`CREATE TYPE "public"."notification_outbox_status_enum" AS ENUM('pending', 'processed', 'failed')`);

        // --- notifications table ---
        await queryRunner.query(`CREATE TABLE "notifications" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "recipient_id" uuid NOT NULL, "type" "public"."notification_type_enum" NOT NULL, "title" character varying(200) NOT NULL, "message" text NOT NULL, "channel" "public"."notification_channel_enum" NOT NULL DEFAULT 'in_app', "status" "public"."notification_status_enum" NOT NULL DEFAULT 'pending', "priority" "public"."notification_priority_enum" NOT NULL DEFAULT 'normal', "entity_type" character varying(100), "entity_id" uuid, "metadata" jsonb, "read_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_notifications_id" PRIMARY KEY ("id"))`);

        await queryRunner.query(`CREATE INDEX "IDX_notifications_recipient_id" ON "notifications"  ("recipient_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_notifications_status" ON "notifications"  ("status") `);
        await queryRunner.query(`CREATE INDEX "IDX_notifications_type" ON "notifications"  ("type") `);
        await queryRunner.query(`CREATE INDEX "IDX_notifications_created_at" ON "notifications"  ("created_at") `);

        await queryRunner.query(`ALTER TABLE "notifications" ADD CONSTRAINT "FK_notifications_recipient_id" FOREIGN KEY ("recipient_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);

        // --- notification_templates table ---
        await queryRunner.query(`CREATE TABLE "notification_templates" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "code" character varying(100) NOT NULL, "name" character varying(200) NOT NULL, "subject" text NOT NULL, "body" text NOT NULL, "channel" character varying(50) NOT NULL, "is_active" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_notification_templates_id" PRIMARY KEY ("id"), CONSTRAINT "UQ_notification_templates_code" UNIQUE ("code"))`);

        // --- notification_preferences table ---
        await queryRunner.query(`CREATE TABLE "notification_preferences" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "channel" character varying(50) NOT NULL, "enabled" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_notification_preferences_id" PRIMARY KEY ("id"), CONSTRAINT "UQ_notification_preferences_user_id_channel" UNIQUE ("user_id", "channel"))`);

        await queryRunner.query(`ALTER TABLE "notification_preferences" ADD CONSTRAINT "FK_notification_preferences_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);

        // --- notification_delivery_logs table ---
        await queryRunner.query(`CREATE TYPE "public"."notification_delivery_log_channel_enum" AS ENUM('in_app', 'email')`);
        await queryRunner.query(`CREATE TYPE "public"."notification_delivery_log_status_enum" AS ENUM('pending', 'sent', 'failed')`);

        await queryRunner.query(`CREATE TABLE "notification_delivery_logs" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "notification_id" uuid NOT NULL, "channel" "public"."notification_delivery_log_channel_enum" NOT NULL, "status" "public"."notification_delivery_log_status_enum" NOT NULL DEFAULT 'pending', "error_message" text, "sent_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_notification_delivery_logs_id" PRIMARY KEY ("id"))`);

        await queryRunner.query(`CREATE INDEX "IDX_notification_delivery_logs_notification_id" ON "notification_delivery_logs"  ("notification_id") `);
        await queryRunner.query(`CREATE INDEX "IDX_notification_delivery_logs_channel" ON "notification_delivery_logs"  ("channel") `);
        await queryRunner.query(`CREATE INDEX "IDX_notification_delivery_logs_status" ON "notification_delivery_logs"  ("status") `);

        await queryRunner.query(`ALTER TABLE "notification_delivery_logs" ADD CONSTRAINT "FK_notification_delivery_logs_notification_id" FOREIGN KEY ("notification_id") REFERENCES "notifications"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);

        // --- notification_outbox table ---
        await queryRunner.query(`CREATE TABLE "notification_outbox" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "recipient_id" uuid NOT NULL, "type" character varying(100) NOT NULL, "title" character varying(200) NOT NULL, "message" text NOT NULL, "channel" character varying(50) NOT NULL, "status" "public"."notification_outbox_status_enum" NOT NULL DEFAULT 'pending', "entity_type" character varying(100), "entity_id" uuid, "metadata" jsonb, "attempts" integer NOT NULL DEFAULT 0, "max_attempts" integer NOT NULL DEFAULT 3, "error_message" text, "processed_at" TIMESTAMP WITH TIME ZONE, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_notification_outbox_id" PRIMARY KEY ("id"))`);

        await queryRunner.query(`CREATE INDEX "IDX_notification_outbox_status" ON "notification_outbox"  ("status") `);
        await queryRunner.query(`CREATE INDEX "IDX_notification_outbox_created_at" ON "notification_outbox"  ("created_at") `);
        await queryRunner.query(`CREATE INDEX "IDX_notification_outbox_recipient_id" ON "notification_outbox"  ("recipient_id") `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."IDX_notification_outbox_recipient_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_notification_outbox_created_at"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_notification_outbox_status"`);
        await queryRunner.query(`DROP TABLE "notification_outbox"`);
        await queryRunner.query(`DROP TYPE "public"."notification_outbox_status_enum"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_notification_delivery_logs_status"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_notification_delivery_logs_channel"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_notification_delivery_logs_notification_id"`);
        await queryRunner.query(`ALTER TABLE "notification_delivery_logs" DROP CONSTRAINT "FK_notification_delivery_logs_notification_id"`);
        await queryRunner.query(`DROP TABLE "notification_delivery_logs"`);
        await queryRunner.query(`DROP TYPE "public"."notification_delivery_log_status_enum"`);
        await queryRunner.query(`DROP TYPE "public"."notification_delivery_log_channel_enum"`);
        await queryRunner.query(`ALTER TABLE "notification_preferences" DROP CONSTRAINT "FK_notification_preferences_user_id"`);
        await queryRunner.query(`DROP TABLE "notification_preferences"`);
        await queryRunner.query(`DROP TABLE "notification_templates"`);
        await queryRunner.query(`ALTER TABLE "notifications" DROP CONSTRAINT "FK_notifications_recipient_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_notifications_created_at"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_notifications_type"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_notifications_status"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_notifications_recipient_id"`);
        await queryRunner.query(`DROP TABLE "notifications"`);
        await queryRunner.query(`DROP TYPE "public"."notification_priority_enum"`);
        await queryRunner.query(`DROP TYPE "public"."notification_status_enum"`);
        await queryRunner.query(`DROP TYPE "public"."notification_channel_enum"`);
        await queryRunner.query(`DROP TYPE "public"."notification_type_enum"`);
    }

}
