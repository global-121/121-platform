import { MigrationInterface, QueryRunner } from 'typeorm';

export class KoboType1792075114643 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "121-service"."program_registration_attribute" ADD "koboInferredType" character varying`,
    );

    await queryRunner.query(
      `ALTER TABLE "121-service"."program_registration_attribute" ALTER COLUMN "koboInferredType" DROP NOT NULL`,
    );

    await queryRunner.query(
      `ALTER TABLE "121-service"."program_registration_attribute" ALTER COLUMN "type" DROP NOT NULL`,
    );

    await queryRunner.query(
      `UPDATE "121-service"."program_registration_attribute" AS attribute
       SET "koboInferredType" = attribute."type",
           "type" = NULL
       FROM "121-service"."kobo" AS kobo
       WHERE kobo."programId" = attribute."programId"`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `UPDATE "121-service"."program_registration_attribute"
       SET "type" = "koboInferredType"
       WHERE "type" IS NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "121-service"."program_registration_attribute" ALTER COLUMN "type" SET NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "121-service"."program_registration_attribute" DROP COLUMN "koboInferredType"`,
    );
  }
}
