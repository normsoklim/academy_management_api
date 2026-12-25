import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateNotificationTables1798400000000 implements MigrationInterface {
    name = 'CreateNotificationTables1798400000000'

    public async up(queryRunner: QueryRunner): Promise<void> {
        // --- 1. notifications table ---
        await queryRunner.query(`CREATE TABLE "notifications" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "category" character varying(50) NOT NULL, "event_key" character varying(100), "title" character varying(255) NOT NULL, "message" text NOT NULL, "data" jsonb NOT NULL DEFAULT '{}'::jsonb, "action_url" character varying(500), "priority" character varying(20) NOT NULL DEFAULT 'NORMAL', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_notifications_id" PRIMARY KEY ("id"), CONSTRAINT "CHK_notifications_priority" CHECK ("priority" IN ('LOW', 'NORMAL', 'HIGH', 'URGENT')), CONSTRAINT "FK_notifications_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION)`);

        await queryRunner.query(`CREATE INDEX "IDX_notifications_user_id_created_at" ON "notifications"  ("user_id", "created_at" DESC) `);
        await queryRunner.query(`CREATE INDEX "IDX_notifications_user_id_category_created_at" ON "notifications"  ("user_id", "category", "created_at" DESC) `);

        // --- 2. notification_deliveries table ---
        await queryRunner.query(`CREATE TABLE "notification_deliveries" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "notification_id" uuid NOT NULL, "channel" character varying(20) NOT NULL, "recipient" character varying(255) NOT NULL, "status" character varying(20) NOT NULL DEFAULT 'PENDING', "provider_message_id" character varying(255), "attempts" integer NOT NULL DEFAULT 0, "max_attempts" integer NOT NULL DEFAULT 5, "next_retry_at" TIMESTAMP WITH TIME ZONE, "sent_at" TIMESTAMP WITH TIME ZONE, "delivered_at" TIMESTAMP WITH TIME ZONE, "read_at" TIMESTAMP WITH TIME ZONE, "failed_at" TIMESTAMP WITH TIME ZONE, "last_error" text, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_notification_deliveries_id" PRIMARY KEY ("id"), CONSTRAINT "UQ_notification_deliveries_notification_id_channel" UNIQUE ("notification_id", "channel"), CONSTRAINT "CHK_notification_deliveries_channel" CHECK ("channel" IN ('EMAIL', 'IN_APP')), CONSTRAINT "CHK_notification_deliveries_status" CHECK ("status" IN ('PENDING', 'PROCESSING', 'SENT', 'DELIVERED', 'FAILED', 'CANCELLED')), CONSTRAINT "CHK_notification_deliveries_attempts" CHECK ("attempts" >= 0 AND "max_attempts" > 0 AND "attempts" <= "max_attempts"), CONSTRAINT "CHK_notification_deliveries_read_at" CHECK ("read_at" IS NULL OR "channel" = 'IN_APP'), CONSTRAINT "FK_notification_deliveries_notification_id" FOREIGN KEY ("notification_id") REFERENCES "notifications"("id") ON DELETE RESTRICT ON UPDATE NO ACTION)`);

        await queryRunner.query(`CREATE INDEX "IDX_notification_deliveries_status_next_retry_at" ON "notification_deliveries"  ("status", "next_retry_at") `);
        await queryRunner.query(`CREATE INDEX "IDX_notification_deliveries_notification_id" ON "notification_deliveries"  ("notification_id") `);

        // --- 3. notification_delivery_attempts table ---
        await queryRunner.query(`CREATE TABLE "notification_delivery_attempts" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "delivery_id" uuid NOT NULL, "attempt_number" integer NOT NULL, "status" character varying(20) NOT NULL, "provider_message_id" character varying(255), "error_code" character varying(100), "error_message" text, "attempted_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_notification_delivery_attempts_id" PRIMARY KEY ("id"), CONSTRAINT "UQ_notification_delivery_attempts_delivery_id_attempt_number" UNIQUE ("delivery_id", "attempt_number"), CONSTRAINT "CHK_notification_attempt_number" CHECK ("attempt_number" > 0), CONSTRAINT "CHK_notification_attempt_status" CHECK ("status" IN ('SUCCESS', 'FAILED')), CONSTRAINT "FK_notification_delivery_attempts_delivery_id" FOREIGN KEY ("delivery_id") REFERENCES "notification_deliveries"("id") ON DELETE RESTRICT ON UPDATE NO ACTION)`);

        await queryRunner.query(`CREATE INDEX "IDX_notification_delivery_attempts_delivery_id_attempted_at" ON "notification_delivery_attempts"  ("delivery_id", "attempted_at" DESC) `);

        // --- 4. notification_templates table ---
        await queryRunner.query(`CREATE TABLE "notification_templates" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "template_key" character varying(100) NOT NULL, "name" character varying(150) NOT NULL, "channel" character varying(20) NOT NULL, "subject" character varying(255), "title_template" character varying(255), "body_template" text, "html_template" text,         "variables" jsonb NOT NULL DEFAULT '[]'::jsonb,
        "is_active" boolean NOT NULL DEFAULT true,
        "version" integer NOT NULL DEFAULT 1,
        "description" text, "created_by" uuid, "updated_by" uuid, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deleted_at" TIMESTAMP WITH TIME ZONE, CONSTRAINT "PK_notification_templates_id" PRIMARY KEY ("id"), CONSTRAINT "UQ_notification_templates_template_key" UNIQUE ("template_key"), CONSTRAINT "CHK_notification_templates_channel" CHECK ("channel" IN ('EMAIL', 'IN_APP')), CONSTRAINT "FK_notification_templates_created_by" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION, CONSTRAINT "FK_notification_templates_updated_by" FOREIGN KEY ("updated_by") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION)`);

        // --- 5. notification_preferences table ---
        await queryRunner.query(`CREATE TABLE "notification_preferences" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "user_id" uuid NOT NULL, "category" character varying(50) NOT NULL, "channel" character varying(20) NOT NULL, "is_enabled" boolean NOT NULL DEFAULT true, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_notification_preferences_id" PRIMARY KEY ("id"), CONSTRAINT "UQ_notification_preferences_user_id_category_channel" UNIQUE ("user_id", "category", "channel"), CONSTRAINT "CHK_notification_preferences_channel" CHECK ("channel" IN ('EMAIL', 'IN_APP')), CONSTRAINT "FK_notification_preferences_user_id" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE NO ACTION)`);

        // --- 6. notification_outbox table ---
        await queryRunner.query(`CREATE TABLE "notification_outbox" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "event_key" character varying(100) NOT NULL, "aggregate_type" character varying(100) NOT NULL, "aggregate_id" uuid NOT NULL, "idempotency_key" character varying(255) NOT NULL, "payload" jsonb NOT NULL, "status" character varying(20) NOT NULL DEFAULT 'PENDING', "attempts" integer NOT NULL DEFAULT 0, "next_retry_at" TIMESTAMP WITH TIME ZONE, "processed_at" TIMESTAMP WITH TIME ZONE, "last_error" text, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),         CONSTRAINT "PK_notification_outbox_id" PRIMARY KEY ("id"), CONSTRAINT "UQ_notification_outbox_idempotency" UNIQUE ("idempotency_key"), CONSTRAINT "CHK_notification_outbox_status" CHECK ("status" IN ('PENDING', 'PROCESSING', 'PUBLISHED', 'FAILED')), CONSTRAINT "CHK_notification_outbox_attempts" CHECK ("attempts" >= 0))`);

        await queryRunner.query(`CREATE INDEX "IDX_notification_outbox_status_next_retry_at" ON "notification_outbox"  ("status", "next_retry_at") `);
        await queryRunner.query(`CREATE INDEX "IDX_notification_outbox_created_at" ON "notification_outbox"  ("created_at") `);
        await queryRunner.query(`CREATE INDEX "IDX_notification_outbox_pending" ON "notification_outbox"  ("next_retry_at", "created_at") WHERE "status" IN ('PENDING', 'FAILED') `);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`DROP INDEX "public"."IDX_notification_outbox_pending"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_notification_outbox_created_at"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_notification_outbox_status_next_retry_at"`);
        await queryRunner.query(`ALTER TABLE "notification_outbox" DROP CONSTRAINT "CHK_notification_outbox_attempts"`);
        await queryRunner.query(`ALTER TABLE "notification_outbox" DROP CONSTRAINT "CHK_notification_outbox_status"`);
        await queryRunner.query(`ALTER TABLE "notification_outbox" DROP CONSTRAINT "UQ_notification_outbox_idempotency"`);
        await queryRunner.query(`DROP TABLE "notification_outbox"`);

        await queryRunner.query(`ALTER TABLE "notification_preferences" DROP CONSTRAINT "FK_notification_preferences_user_id"`);
        await queryRunner.query(`ALTER TABLE "notification_preferences" DROP CONSTRAINT "CHK_notification_preferences_channel"`);
        await queryRunner.query(`ALTER TABLE "notification_preferences" DROP CONSTRAINT "UQ_notification_preferences_user_id_category_channel"`);
        await queryRunner.query(`DROP TABLE "notification_preferences"`);

        await queryRunner.query(`ALTER TABLE "notification_templates" DROP CONSTRAINT "FK_notification_templates_updated_by"`);
        await queryRunner.query(`ALTER TABLE "notification_templates" DROP CONSTRAINT "FK_notification_templates_created_by"`);
        await queryRunner.query(`ALTER TABLE "notification_templates" DROP CONSTRAINT "CHK_notification_templates_channel"`);
        await queryRunner.query(`ALTER TABLE "notification_templates" DROP CONSTRAINT "UQ_notification_templates_template_key"`);
        await queryRunner.query(`DROP TABLE "notification_templates"`);

        await queryRunner.query(`ALTER TABLE "notification_delivery_attempts" DROP CONSTRAINT "FK_notification_delivery_attempts_delivery_id"`);
        await queryRunner.query(`ALTER TABLE "notification_delivery_attempts" DROP CONSTRAINT "CHK_notification_attempt_status"`);
        await queryRunner.query(`ALTER TABLE "notification_delivery_attempts" DROP CONSTRAINT "CHK_notification_attempt_number"`);
        await queryRunner.query(`ALTER TABLE "notification_delivery_attempts" DROP CONSTRAINT "UQ_notification_delivery_attempts_delivery_id_attempt_number"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_notification_delivery_attempts_delivery_id_attempted_at"`);
        await queryRunner.query(`DROP TABLE "notification_delivery_attempts"`);

        await queryRunner.query(`ALTER TABLE "notification_deliveries" DROP CONSTRAINT "FK_notification_deliveries_notification_id"`);
        await queryRunner.query(`ALTER TABLE "notification_deliveries" DROP CONSTRAINT "CHK_notification_deliveries_read_at"`);
        await queryRunner.query(`ALTER TABLE "notification_deliveries" DROP CONSTRAINT "CHK_notification_deliveries_attempts"`);
        await queryRunner.query(`ALTER TABLE "notification_deliveries" DROP CONSTRAINT "CHK_notification_deliveries_status"`);
        await queryRunner.query(`ALTER TABLE "notification_deliveries" DROP CONSTRAINT "CHK_notification_deliveries_channel"`);
        await queryRunner.query(`ALTER TABLE "notification_deliveries" DROP CONSTRAINT "UQ_notification_deliveries_notification_id_channel"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_notification_deliveries_notification_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_notification_deliveries_status_next_retry_at"`);
        await queryRunner.query(`DROP TABLE "notification_deliveries"`);

        await queryRunner.query(`ALTER TABLE "notifications" DROP CONSTRAINT "FK_notifications_user_id"`);
        await queryRunner.query(`ALTER TABLE "notifications" DROP CONSTRAINT "CHK_notifications_priority"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_notifications_user_id_category_created_at"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_notifications_user_id_created_at"`);
        await queryRunner.query(`DROP TABLE "notifications"`);
    }

}
