import { MigrationInterface, QueryRunner } from 'typeorm';

const registrationViewQuery = `SELECT "registration"."id" AS "id", "registration"."created" AS "created", "registration"."referenceId" AS "referenceId", "registration"."registrationStatus" AS "status", "registration"."programId" AS "programId", "registration"."preferredLanguage" AS "preferredLanguage", "registration"."inclusionScore" AS "inclusionScore", "registration"."paymentCount" AS "paymentCount", "registration"."paymentAmountMultiplier" AS "paymentAmountMultiplier", "registration"."maxPayments" AS "maxPayments", "registration"."scope" AS "scope", "fspconfig"."label" AS "programFspConfigurationLabel", CAST(CONCAT('PA #',registration."registrationProgramId") as VARCHAR) AS "personAffectedSequence", registration."registrationProgramId" AS "registrationProgramId", fspconfig."name" AS "programFspConfigurationName", fspconfig."id" AS "programFspConfigurationId", fspconfig."fspName" AS "fspName", "registration"."maxPayments" - "registration"."paymentCount" AS "paymentCountRemaining", "registration"."paymentAmountMultiplier"::text::numeric * "program"."fixedTransferValueNumeric" AS "transferValue", COALESCE("message"."type" || ': ' || "message"."status",'no messages yet') AS "lastMessageStatus", \n        (CASE
            WHEN dup."registrationId" IS NOT NULL THEN 'duplicate'
        ELSE 'unique'
        END)
         AS "duplicateStatus" FROM "121-service"."registration" "registration" LEFT JOIN "121-service"."program_fsp_configuration" "fspconfig" ON "fspconfig"."id"="registration"."programFspConfigurationId"  LEFT JOIN "121-service"."program" "program" ON "program"."id"="registration"."programId"  LEFT JOIN "121-service"."latest_message" "latestMessage" ON "latestMessage"."registrationId"="registration"."id" LEFT JOIN "121-service"."twilio_message" "message" ON "message"."id"="latestMessage"."messageId"  LEFT JOIN (SELECT distinct d1."registrationId" FROM "121-service"."registration_attribute_data" "d1" INNER JOIN "121-service"."registration_attribute_data" "d2" ON d1."programRegistrationAttributeId" = d2."programRegistrationAttributeId" AND "d1"."value" = "d2"."value" AND d1."registrationId" != d2."registrationId"  INNER JOIN "121-service"."registration" "registration1" ON d1."registrationId" = "registration1"."id" AND registration1."registrationStatus" != 'declined'  INNER JOIN "121-service"."registration" "registration2" ON d2."registrationId" = "registration2"."id" AND registration2."registrationStatus" != 'declined'  INNER JOIN "121-service"."program_registration_attribute" "pra" ON d1."programRegistrationAttributeId" = "pra"."id" WHERE "d1"."value" != '' AND "d2"."value" != '' AND pra."duplicateCheck" = true AND \n              NOT EXISTS (
                SELECT 1
                FROM "121-service".unique_registration_pair rup
                WHERE rup."smallerRegistrationId" = LEAST(d1."registrationId", d2."registrationId")
                  AND rup."largerRegistrationId" = GREATEST(d1."registrationId", d2."registrationId")
              )) "dup" ON "registration"."id" = dup."registrationId" ORDER BY "registration"."registrationProgramId" ASC`;

export class RegistrationViewDuplicateCheckPerformance1796987515364 implements MigrationInterface {
  name = 'RegistrationViewDuplicateCheckPerformance1796987515364';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // CREATE OR REPLACE keeps the dependent transaction_view intact, as the column list is unchanged
    await queryRunner.query(
      `CREATE OR REPLACE VIEW "121-service"."registration_view" AS ${registrationViewQuery}`,
    );
    await queryRunner.query(
      `UPDATE "121-service"."typeorm_metadata" SET "value" = $1 WHERE "type" = $2 AND "name" = $3 AND "schema" = $4`,
      [registrationViewQuery, 'VIEW', 'registration_view', '121-service'],
    );
  }

  public async down(_queryRunner: QueryRunner): Promise<void> {
    // No down migration
  }
}
