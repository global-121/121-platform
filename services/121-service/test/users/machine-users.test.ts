import { HttpStatus } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { TypeOrmModule } from '@nestjs/typeorm';
import { DataSource, Equal } from 'typeorm';

import { ORMConfig } from '@121-service/src/ormconfig';
import { ProgramAttachmentEntity } from '@121-service/src/programs/program-attachments/program-attachment.entity';
import { SeedScript } from '@121-service/src/scripts/enum/seed-script.enum';
import { UserApiKeyEntity } from '@121-service/src/user/user-api-keys/user-api-key.entity';
import { getAccessTokenOrganizationAdmin } from '@121-service/test/helpers/user.helper';
import {
  getAccessToken,
  getServer,
  resetDB,
} from '@121-service/test/helpers/utility.helper';
import { programIdPV } from '@121-service/test/registrations/pagination/pagination-data';

describe('/ Machine users', () => {
  let moduleRef: TestingModule;
  let dataSource: DataSource;
  let accessToken: string;

  const createMachineUser = async ({
    username,
    creatorAccessToken = accessToken,
  }: {
    username: string;
    creatorAccessToken?: string;
  }) =>
    await getServer()
      .post('/users/machine-users')
      .set('Cookie', [creatorAccessToken])
      .send({ username });

  const deleteUser = async ({ userId }: { userId: number }) =>
    await getServer().delete(`/users/${userId}`).set('Cookie', [accessToken]);

  const hasStoredApiKey = async ({
    userId,
  }: {
    userId: number;
  }): Promise<boolean> =>
    await dataSource
      .getRepository(UserApiKeyEntity)
      .existsBy({ userId: Equal(userId) });

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        TypeOrmModule.forRoot({
          ...ORMConfig,
          entities: ['src/**/*.entity.ts'],
          subscribers: [],
        }),
      ],
    }).compile();

    dataSource = moduleRef.get(DataSource);

    await resetDB({ seedScript: SeedScript.testMultiple });
    accessToken = await getAccessToken();
  });

  afterAll(async () => {
    await moduleRef.close();
  });

  describe('when creating a machine user', () => {
    it('returns an API key and does not store it in plaintext', async () => {
      // Act
      const response = await createMachineUser({
        username: 'created-machine-user',
      });

      // Assert
      expect(response.status).toBe(HttpStatus.CREATED);
      const { id: userId, apiKey } = response.body;
      const userApiKey = await dataSource
        .getRepository(UserApiKeyEntity)
        .findOneByOrFail({ userId: Equal(userId) });
      expect(apiKey).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(userApiKey.apiKey).not.toBe(apiKey);
    });

    it('rejects a username that is already taken', async () => {
      // Arrange
      const username = 'duplicate-machine-user';
      await createMachineUser({ username });

      // Act
      const response = await createMachineUser({ username });

      // Assert
      expect(response.status).toBe(HttpStatus.BAD_REQUEST);
    });

    it('rejects a username with characters that are not allowed', async () => {
      // Act
      const response = await createMachineUser({
        username: 'machine-user@example.org',
      });

      // Assert
      expect(response.status).toBe(HttpStatus.BAD_REQUEST);
    });

    it('is forbidden for an organization admin who is not an admin', async () => {
      // Arrange
      const creatorAccessToken = await getAccessTokenOrganizationAdmin({
        adminAccessToken: accessToken,
      });

      // Act
      const response = await createMachineUser({
        username: 'forbidden-machine-user',
        creatorAccessToken,
      });

      // Assert
      expect(response.status).toBe(HttpStatus.FORBIDDEN);
    });
  });

  describe('when deleting a machine user', () => {
    it('deletes its API key together with the user', async () => {
      // Arrange
      const {
        body: { id: userId },
      } = await createMachineUser({ username: 'deleted-machine-user' });

      // Act
      const response = await deleteUser({ userId });

      // Assert
      expect(response.status).toBe(HttpStatus.OK);
      expect(await hasStoredApiKey({ userId })).toBe(false);
    });

    it('still deletes its API key when the user cannot be deleted because of related activity', async () => {
      // Arrange
      const {
        body: { id: userId },
      } = await createMachineUser({ username: 'machine-user-with-activity' });
      await dataSource.getRepository(ProgramAttachmentEntity).save({
        programId: programIdPV,
        userId,
        filename: 'attachment.pdf',
        mimetype: 'application/pdf',
        blobName: 'attachment.pdf',
      });

      // Act
      const response = await deleteUser({ userId });

      // Assert
      expect(response.status).toBe(HttpStatus.CONFLICT);
      expect(await hasStoredApiKey({ userId })).toBe(false);
    });
  });
});
