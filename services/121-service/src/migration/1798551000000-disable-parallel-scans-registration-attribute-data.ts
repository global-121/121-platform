import { MigrationInterface, QueryRunner } from 'typeorm';

export class DisableParallelScansRegistrationAttributeData1798551000000 implements MigrationInterface {
  name = 'DisableParallelScansRegistrationAttributeData1798551000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Only disables parallel scans of this table; other tables can still be scanned in parallel.
    // This prevents the duplicate check in registration_view from being planned as a parallel DISTINCT (PostgreSQL 15+).
    // A parallel DISTINCT is recomputed on every re-execution, which makes queries on the view never finish when PostgreSQL underestimates the number of registrations, e.g. directly after a bulk import or bulk status change.
    await queryRunner.query(
      `ALTER TABLE "121-service"."registration_attribute_data" SET (parallel_workers = 0)`,
    );
  }

  public async down(_queryRunner: QueryRunner): Promise<void> {
    // No down migration
  }
}
