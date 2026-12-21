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
import { programIdPV } from '@121-service/test/registrations/pagination/pagination-data';

describe('/ Machine user authentication with an API key', () => {
  let adminAccessToken: string;
  let apiKey: string;

  beforeAll(async () => {
    await resetDB({ seedScript: SeedScript.testMultiple });
    adminAccessToken = await getAccessToken();

    const { body: machineUser } = await getServer()
      .post('/users/machine-users')
      .set('Cookie', [adminAccessToken])
      .send({ username: 'machine-user-pv' });
    await assignUserToProgram({
      programId: programIdPV,
      userId: machineUser.id,
      roles: [DefaultUserRole.View],
      adminAccessToken,
    });
    apiKey = machineUser.apiKey;
  });

  it('authenticates a machine user with its API key', async () => {
    // Act
    const response = await getServer()
      .get(`/programs/${programIdPV}/registrations`)
      .set(API_KEY_HEADER_NAME, apiKey);

    // Assert
    expect(response.status).toBe(HttpStatus.OK);
  });

  it('rejects an unknown API key', async () => {
    // Act
    const response = await getServer()
      .get(`/programs/${programIdPV}/registrations`)
      .set(API_KEY_HEADER_NAME, 'a'.repeat(43));

    // Assert
    expect(response.status).toBe(HttpStatus.UNAUTHORIZED);
  });

  it('authenticates with the cookie of a logged-in admin when the request also has an API key', async () => {
    // Act
    const response = await getServer()
      .post('/users/machine-users')
      .set('Cookie', [adminAccessToken])
      .set(API_KEY_HEADER_NAME, apiKey)
      .send({ username: 'created-with-api-key-in-request' });

    // Assert
    expect(response.status).toBe(HttpStatus.CREATED);
  });
});
