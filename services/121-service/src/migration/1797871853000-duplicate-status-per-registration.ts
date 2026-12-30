import { MigrationInterface, QueryRunner } from 'typeorm';

const transactionViewQuery = `SELECT "t"."id" AS "id", "t"."transferValueNumeric" AS "transferValue", "t"."userId" AS "userId", "t"."created" AS "created", "t"."updated" AS "updated", "t"."status" AS "status", "t"."paymentId" AS "paymentId", "t"."registrationId" AS "registrationId", "event"."errorMessage" AS "errorMessage", "event"."programFspConfigurationId" AS "programFspConfigurationId", "fspconfig"."label" AS "programFspConfigurationLabel", "fspconfig"."name" AS "programFspConfigurationName", "fspconfig"."fspName" AS "fspName", "registration"."registrationStatus" AS "registrationStatus", "registration"."registrationProgramId" AS "registrationProgramId", "registration"."referenceId" AS "registrationReferenceId", "registration"."scope" AS "registrationScope", \n        (CASE
            WHEN registration."registrationStatus" != 'declined' AND EXISTS (
              SELECT 1
              FROM "121-service".registration_attribute_data d1
              INNER JOIN "121-service".program_registration_attribute pra
                ON pra.id = d1."programRegistrationAttributeId" AND pra."duplicateCheck" = true
              INNER JOIN "121-service".registration_attribute_data d2
                ON d2."programRegistrationAttributeId" = d1."programRegistrationAttributeId"
                AND d2.value = d1.value
                AND d2."registrationId" != d1."registrationId"
              INNER JOIN "121-service".registration registration2
                ON registration2.id = d2."registrationId"
                AND registration2."registrationStatus" != 'declined'
              WHERE d1."registrationId" = registration.id
                AND d1.value != ''
                AND NOT EXISTS (
                  SELECT 1
                  FROM "121-service".unique_registration_pair rup
                  WHERE rup."smallerRegistrationId" = LEAST(d1."registrationId", d2."registrationId")
                    AND rup."largerRegistrationId" = GREATEST(d1."registrationId", d2."registrationId")
                )
            ) THEN 'duplicate'
        ELSE 'unique'
        END)
         AS "registrationDuplicateStatus" FROM "121-service"."transaction" "t" INNER JOIN "121-service"."last_transaction_event" "lte" ON "t"."id" = "lte"."transactionId"  LEFT JOIN "121-service"."transaction_event" "event" ON "lte"."transactionEventId" = "event"."id"  LEFT JOIN "121-service"."program_fsp_configuration" "fspconfig" ON "event"."programFspConfigurationId" = "fspconfig"."id"  LEFT JOIN "121-service"."registration" "registration" ON "t"."registrationId" = "registration"."id"`;

const registrationViewQuery = `SELECT "registration"."id" AS "id", "registration"."created" AS "created", "registration"."referenceId" AS "referenceId", "registration"."registrationStatus" AS "status", "registration"."programId" AS "programId", "registration"."preferredLanguage" AS "preferredLanguage", "registration"."inclusionScore" AS "inclusionScore", "registration"."paymentCount" AS "paymentCount", "registration"."paymentAmountMultiplier" AS "paymentAmountMultiplier", "registration"."maxPayments" AS "maxPayments", "registration"."scope" AS "scope", "fspconfig"."label" AS "programFspConfigurationLabel", CAST(CONCAT('PA #',registration."registrationProgramId") as VARCHAR) AS "personAffectedSequence", registration."registrationProgramId" AS "registrationProgramId", fspconfig."name" AS "programFspConfigurationName", fspconfig."id" AS "programFspConfigurationId", fspconfig."fspName" AS "fspName", "registration"."maxPayments" - "registration"."paymentCount" AS "paymentCountRemaining", "registration"."paymentAmountMultiplier"::text::numeric * "program"."fixedTransferValueNumeric" AS "transferValue", COALESCE("message"."type" || ': ' || "message"."status",'no messages yet') AS "lastMessageStatus", \n        (CASE
            WHEN registration."registrationStatus" != 'declined' AND EXISTS (
              SELECT 1
              FROM "121-service".registration_attribute_data d1
              INNER JOIN "121-service".program_registration_attribute pra
                ON pra.id = d1."programRegistrationAttributeId" AND pra."duplicateCheck" = true
              INNER JOIN "121-service".registration_attribute_data d2
                ON d2."programRegistrationAttributeId" = d1."programRegistrationAttributeId"
                AND d2.value = d1.value
                AND d2."registrationId" != d1."registrationId"
              INNER JOIN "121-service".registration registration2
                ON registration2.id = d2."registrationId"
                AND registration2."registrationStatus" != 'declined'
              WHERE d1."registrationId" = registration.id
                AND d1.value != ''
                AND NOT EXISTS (
                  SELECT 1
                  FROM "121-service".unique_registration_pair rup
                  WHERE rup."smallerRegistrationId" = LEAST(d1."registrationId", d2."registrationId")
                    AND rup."largerRegistrationId" = GREATEST(d1."registrationId", d2."registrationId")
                )
            ) THEN 'duplicate'
        ELSE 'unique'
        END)
         AS "duplicateStatus" FROM "121-service"."registration" "registration" LEFT JOIN "121-service"."program_fsp_configuration" "fspconfig" ON "fspconfig"."id"="registration"."programFspConfigurationId"  LEFT JOIN "121-service"."program" "program" ON "program"."id"="registration"."programId"  LEFT JOIN "121-service"."latest_message" "latestMessage" ON "latestMessage"."registrationId"="registration"."id" LEFT JOIN "121-service"."twilio_message" "message" ON "message"."id"="latestMessage"."messageId" ORDER BY "registration"."registrationProgramId" ASC`;

export class DuplicateStatusPerRegistration1797871853000 implements MigrationInterface {
  name = 'DuplicateStatusPerRegistration1797871853000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // CREATE OR REPLACE keeps both views and their grants intact, as the column lists are unchanged
    await this.replaceView({
      queryRunner,
      viewName: 'transaction_view',
      viewQuery: transactionViewQuery,
    });
    await this.replaceView({
      queryRunner,
      viewName: 'registration_view',
      viewQuery: registrationViewQuery,
    });
  }

  public async down(_queryRunner: QueryRunner): Promise<void> {
    // No down migration
  }

  private async replaceView({
    queryRunner,
    viewName,
    viewQuery,
  }: {
    queryRunner: QueryRunner;
    viewName: string;
    viewQuery: string;
  }): Promise<void> {
    await queryRunner.query(
      `CREATE OR REPLACE VIEW "121-service"."${viewName}" AS ${viewQuery}`,
    );
    await queryRunner.query(
      `UPDATE "121-service"."typeorm_metadata" SET "value" = $1 WHERE "type" = $2 AND "name" = $3 AND "schema" = $4`,
      [viewQuery, 'VIEW', viewName, '121-service'],
    );
  }
}
