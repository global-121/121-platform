import { MigrationInterface, QueryRunner } from 'typeorm';

export class RenameAdminRoleToDevelopmentAdmin1796889600000 implements MigrationInterface {
  name = 'RenameAdminRoleToDevelopmentAdmin1796889600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // The unique constraint on "role" makes this fail if a custom development-admin role already exists
    await queryRunner.query(`
      UPDATE "121-service"."user_role"
      SET "role" = 'development-admin', "label" = 'Development Admin'
      WHERE "role" = 'admin';
    `);
  }

  public async down(_queryRunner: QueryRunner): Promise<void> {
    // No down migration
  }
}
