import { MigrationInterface, QueryRunner } from "typeorm";

export class CreateAuditLogsTable1797473223122 implements MigrationInterface {
    name = 'CreateAuditLogsTable1797473223122'

    public async up(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`CREATE TABLE "audit_logs" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "actorUserId" uuid, "action" character varying(100) NOT NULL, "entityType" character varying(100) NOT NULL, "entityId" uuid, "description" text, "oldValues" jsonb, "newValues" jsonb, "metadata" jsonb, "ipAddress" character varying(45), "userAgent" text, "requestId" character varying(100), "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_1bb179d048bbc581caa3b013439" PRIMARY KEY ("id"))`);
        await queryRunner.query(`CREATE INDEX "IDX_audit_logs_created_at" ON "audit_logs"  ("createdAt") `);
        await queryRunner.query(`CREATE INDEX "IDX_audit_logs_action" ON "audit_logs"  ("action") `);
        await queryRunner.query(`CREATE INDEX "IDX_audit_logs_entity" ON "audit_logs"  ("entityType", "entityId") `);
        await queryRunner.query(`CREATE INDEX "IDX_audit_logs_actor_user_id" ON "audit_logs"  ("actorUserId") `);
        await queryRunner.query(`ALTER TABLE "audit_logs" ADD CONSTRAINT "FK_audit_logs_actor_user_id" FOREIGN KEY ("actorUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION`);
    }

    public async down(queryRunner: QueryRunner): Promise<void> {
        await queryRunner.query(`ALTER TABLE "audit_logs" DROP CONSTRAINT "FK_audit_logs_actor_user_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_audit_logs_actor_user_id"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_audit_logs_entity"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_audit_logs_action"`);
        await queryRunner.query(`DROP INDEX "public"."IDX_audit_logs_created_at"`);
        await queryRunner.query(`DROP TABLE "audit_logs"`);
    }

}
