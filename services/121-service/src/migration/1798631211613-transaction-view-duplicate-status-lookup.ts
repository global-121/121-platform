import { MigrationInterface, QueryRunner } from 'typeorm';

const transactionViewQuery = `SELECT "t"."id" AS "id", "t"."transferValueNumeric" AS "transferValue", "t"."userId" AS "userId", "t"."created" AS "created", "t"."updated" AS "updated", "t"."status" AS "status", "t"."paymentId" AS "paymentId", "t"."registrationId" AS "registrationId", "event"."errorMessage" AS "errorMessage", "event"."programFspConfigurationId" AS "programFspConfigurationId", "fspconfig"."label" AS "programFspConfigurationLabel", "fspconfig"."name" AS "programFspConfigurationName", "fspconfig"."fspName" AS "fspName", "registration"."registrationStatus" AS "registrationStatus", "registration"."registrationProgramId" AS "registrationProgramId", "registration"."referenceId" AS "registrationReferenceId", "registration"."scope" AS "registrationScope", (CASE WHEN (SELECT jsonb_object_agg("registrationview"."id", true) FROM "121-service"."registration_view" "registrationview" WHERE registrationview."duplicateStatus" = 'duplicate') ? CAST(t."registrationId" AS text) THEN 'duplicate' ELSE 'unique' END) AS "registrationDuplicateStatus" FROM "121-service"."transaction" "t" INNER JOIN "121-service"."last_transaction_event" "lte" ON "t"."id" = "lte"."transactionId"  LEFT JOIN "121-service"."transaction_event" "event" ON "lte"."transactionEventId" = "event"."id"  LEFT JOIN "121-service"."program_fsp_configuration" "fspconfig" ON "event"."programFspConfigurationId" = "fspconfig"."id"  LEFT JOIN "121-service"."registration" "registration" ON "t"."registrationId" = "registration"."id"`;

export class TransactionViewDuplicateStatusLookup1798631211613 implements MigrationInterface {
  name = 'TransactionViewDuplicateStatusLookup1798631211613';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // The duplicate status no longer comes from a join with registration_view per transaction, but from a lookup that is evaluated once per query.
    // The join made queries on this view never finish when PostgreSQL underestimates the number of transactions, e.g. directly after creating a large payment.
    await queryRunner.query(
      `CREATE OR REPLACE VIEW "121-service"."transaction_view" AS ${transactionViewQuery}`,
    );
    await queryRunner.query(
      `UPDATE "121-service"."typeorm_metadata" SET "value" = $1 WHERE "type" = $2 AND "name" = $3 AND "schema" = $4`,
      [transactionViewQuery, 'VIEW', 'transaction_view', '121-service'],
    );
  }

  public async down(_queryRunner: QueryRunner): Promise<void> {
    // No down migration
  }
}
