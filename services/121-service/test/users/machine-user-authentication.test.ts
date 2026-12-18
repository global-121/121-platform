import { HttpStatus } from '@nestjs/common';

import { SeedScript } from '@121-service/src/scripts/enum/seed-script.enum';
import { API_KEY_HEADER_NAME } from '@121-service/src/strategies/api-key-header-name.const';
import { DefaultUserRole } from '@121-service/src/user/enum/user-role.enum';
import {
  assignUserToProgram,
  getAccessToken,
  getServer,
  resetDB,
} from '@121-service/test/helpers/utility.helper';
import {
  programIdOCW,
  programIdPV,
} from '@121-service/test/registrations/pagination/pagination-data';

describe('/ Machine user authentication with an API key', () => {
  let adminAccessToken: string;
  let apiKey: string;

  const createMachineUserAssignedToProgramPV = async ({
    username,
  }: {
    username: string;
  }): Promise<{ id: number; apiKey: string }> => {
    const { body } = await getServer()
      .post('/users/machine-users')
      .set('Cookie', [adminAccessToken])
      .send({ username });
    await assignUserToProgram({
      programId: programIdPV,
      userId: body.id,
      roles: [DefaultUserRole.View],
      adminAccessToken,
    });
    return body;
  };

  const getWithApiKey = async ({ path }: { path: string }) =>
    await getServer().get(path).set(API_KEY_HEADER_NAME, apiKey);

  beforeAll(async () => {
    await resetDB({ seedScript: SeedScript.testMultiple });
    adminAccessToken = await getAccessToken();
    ({ apiKey } = await createMachineUserAssignedToProgramPV({
      username: 'machine-user-pv',
    }));
  });

  describe('on an endpoint that requires permissions', () => {
    it('gives access to a program in which the machine user has the permissions', async () => {
      // Act
      const response = await getWithApiKey({
        path: `/programs/${programIdPV}/registrations`,
      });

      // Assert
      expect(response.status).toBe(HttpStatus.OK);
    });

    it('forbids access to a program the machine user is not assigned to', async () => {
      // Act
      const response = await getWithApiKey({
        path: `/programs/${programIdOCW}/registrations`,
      });

      // Assert
      expect(response.status).toBe(HttpStatus.FORBIDDEN);
    });
  });

  describe('on an endpoint that requires no permissions', () => {
    it('gives access to a program the machine user is assigned to', async () => {
      // Act
      const response = await getWithApiKey({ path: `/programs/${programIdPV}` });

      // Assert
      expect(response.status).toBe(HttpStatus.OK);
    });

    it.each([
      { description: 'a program it is not assigned to', path: `/programs/${programIdOCW}` },
      { description: 'an endpoint without a program', path: '/users/current' },
    ])('forbids access to $description', async ({ path }) => {
      // Act
      const response = await getWithApiKey({ path });

      // Assert
      expect(response.status).toBe(HttpStatus.FORBIDDEN);
    });
  });

  it('forbids a machine user to create machine users, which requires an admin', async () => {
    // Act
    const response = await getServer()
      .post('/users/machine-users')
      .set(API_KEY_HEADER_NAME, apiKey)
      .send({ username: 'created-by-machine-user' });

    // Assert
    expect(response.status).toBe(HttpStatus.FORBIDDEN);
  });

  it('rejects an unknown API key, even when the request also has the cookie of a logged-in admin', async () => {
    // Act
    const response = await getServer()
      .get(`/programs/${programIdPV}/registrations`)
      .set('Cookie', [adminAccessToken])
      .set(API_KEY_HEADER_NAME, 'a'.repeat(43));

    // Assert
    expect(response.status).toBe(HttpStatus.UNAUTHORIZED);
  });

  it('rejects the API key of a deleted machine user', async () => {
    // Arrange
    const deletedMachineUser = await createMachineUserAssignedToProgramPV({
      username: 'deleted-machine-user-pv',
    });
    await getServer()
      .delete(`/users/${deletedMachineUser.id}`)
      .set('Cookie', [adminAccessToken]);

    // Act
    const response = await getServer()
      .get(`/programs/${programIdPV}/registrations`)
      .set(API_KEY_HEADER_NAME, deletedMachineUser.apiKey);

    // Assert
    expect(response.status).toBe(HttpStatus.UNAUTHORIZED);
  });
});
