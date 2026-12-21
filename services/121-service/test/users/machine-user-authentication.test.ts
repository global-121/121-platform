import { HttpStatus } from '@nestjs/common';

import { SeedScript } from '@121-service/src/scripts/enum/seed-script.enum';
import { API_KEY_HEADER_NAME } from '@121-service/src/strategies/api-key-header-name.const';
import { DefaultUserRole } from '@121-service/src/user/enum/user-role.enum';
import {
  getRegistrationEvents,
  importRegistrations,
} from '@121-service/test/helpers/registration.helper';
import {
  assignUserToProgram,
  getAccessToken,
  getServer,
  resetDB,
} from '@121-service/test/helpers/utility.helper';
import {
  programIdOCW,
  programIdPV,
  registrationPV5,
} from '@121-service/test/registrations/pagination/pagination-data';

describe('/ Machine user authentication with an API key', () => {
  let adminAccessToken: string;
  let apiKey: string;

  const createMachineUserAssignedToProgramPV = async ({
    username,
    roles = [DefaultUserRole.View],
  }: {
    username: string;
    roles?: DefaultUserRole[];
  }): Promise<{ id: number; apiKey: string }> => {
    const { body } = await getServer()
      .post('/users/machine-users')
      .set('Cookie', [adminAccessToken])
      .send({ username });
    await assignUserToProgram({
      programId: programIdPV,
      userId: body.id,
      roles,
      adminAccessToken,
    });
    return body;
  };

  const getWithApiKey = async ({ path }: { path: string }) =>
    await getServer().get(path).set(API_KEY_HEADER_NAME, apiKey);

  beforeAll(async () => {
    await resetDB({ seedScript: SeedScript.nlrcMultiple });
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

    it('forbids access to a program it is not assigned to', async () => {
      // Act
      const response = await getWithApiKey({
        path: `/programs/${programIdOCW}`,
      });

      // Assert
      expect(response.status).toBe(HttpStatus.FORBIDDEN);
    });
  });

  describe('on an endpoint that does not accept an API key', () => {
    const endpointsThatDoNotAcceptApiKeys = [
      {
        description: 'without a program',
        createRequest: () => getServer().get('/users/current'),
        statusForAdmin: HttpStatus.OK,
      },
      {
        description: 'that requires an admin',
        createRequest: () =>
          getServer()
            .post('/users/machine-users')
            .send({ username: 'created-by-admin-with-api-key' }),
        statusForAdmin: HttpStatus.CREATED,
      },
    ];

    it.each(endpointsThatDoNotAcceptApiKeys)(
      'does not authenticate with only an API key, on an endpoint $description',
      async ({ createRequest }) => {
        // Act
        const response = await createRequest().set(API_KEY_HEADER_NAME, apiKey);

        // Assert
        expect(response.status).toBe(HttpStatus.UNAUTHORIZED);
      },
    );

    it.each(endpointsThatDoNotAcceptApiKeys)(
      'authenticates with the cookie of a logged-in admin that also sends an API key, on an endpoint $description',
      async ({ createRequest, statusForAdmin }) => {
        // Act
        const response = await createRequest()
          .set('Cookie', [adminAccessToken])
          .set(API_KEY_HEADER_NAME, apiKey);

        // Assert
        expect(response.status).toBe(statusForAdmin);
      },
    );
  });

  it('records the machine user as the actor of a registration change made with its API key', async () => {
    // Arrange
    const importResponse = await importRegistrations(
      programIdPV,
      [registrationPV5],
      adminAccessToken,
    );
    expect(importResponse.status).toBe(HttpStatus.CREATED);
    const machineUser = await createMachineUserAssignedToProgramPV({
      username: 'machine-user-pv-editor',
      roles: [DefaultUserRole.KoboValidationUser],
    });

    // Act
    const updateResponse = await getServer()
      .patch(`/programs/${programIdPV}/registrations/${registrationPV5.referenceId}`)
      .set(API_KEY_HEADER_NAME, machineUser.apiKey)
      .send({ data: { fullName: 'Updated by machine user' }, reason: 'test' });

    // Assert
    expect(updateResponse.status).toBe(HttpStatus.OK);
    const eventsResponse = await getRegistrationEvents({
      programId: programIdPV,
      referenceId: registrationPV5.referenceId,
      accessToken: adminAccessToken,
    });
    expect(eventsResponse.body.data).toContainEqual(
      expect.objectContaining({
        newValue: 'Updated by machine user',
        username: 'machine-user-pv-editor',
      }),
    );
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
