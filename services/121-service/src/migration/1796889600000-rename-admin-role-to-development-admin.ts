import { MigrationInterface, QueryRunner } from 'typeorm';

export class RenameAdminRoleToDevelopmentAdmin1796889600000 implements MigrationInterface {
  name = 'RenameAdminRoleToDevelopmentAdmin1796889600000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "121-service"."user_role"
      SET "role" = 'development-admin', "label" = 'Development Admin'
      WHERE "role" = 'admin'
        AND NOT EXISTS (
          SELECT 1
          FROM "121-service"."user_role"
          WHERE "role" = 'development-admin'
        );
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      UPDATE "121-service"."user_role"
      SET "role" = 'admin', "label" = 'Admin'
      WHERE "role" = 'development-admin'
        AND NOT EXISTS (
          SELECT 1
          FROM "121-service"."user_role"
          WHERE "role" = 'admin'
        );
    `);
  }
}
