import { HttpStatus } from '@nestjs/common';

import { Fsps } from '@121-service/src/fsp-integrations/shared/enum/fsp-name.enum';
import { DebugScope } from '@121-service/src/scripts/enum/debug-scope.enum';
import { SeedScript } from '@121-service/src/scripts/enum/seed-script.enum';
import { API_KEY_HEADER_NAME } from '@121-service/src/strategies/api-key-header-name.const';
import { DefaultUserRole } from '@121-service/src/user/enum/user-role.enum';
import {
  AccessGroupPath,
  getAccessGroupAssignments,
  getAccessGroupRegistrationValues,
  setupAccessGroupLevels,
} from '@121-service/test/helpers/access-group.helper';
import { patchProgram } from '@121-service/test/helpers/program.helper';
import { importRegistrations } from '@121-service/test/helpers/registration.helper';
import {
  assignUserToProgram,
  getAccessToken,
  getServer,
  resetDB,
} from '@121-service/test/helpers/utility.helper';

describe('/ Machine user with a scope and an access group', () => {
  const programId = 1;
  const machineUserScope = DebugScope.Turkana;
  const machineUserAccessGroupPath = 'noord-holland/haarlem';
  const otherAccessGroupPath = 'zuid-holland/rotterdam';

  const createRegistration = ({
    name,
    scope,
    path,
  }: {
    name: string;
    scope: DebugScope;
    path: AccessGroupPath;
  }) => ({
    referenceId: `machine-user-${name}`,
    programFspConfigurationName: Fsps.safaricom,
    phoneNumber: '254708374200',
    fullName: name,
    nationalId: '32121321',
    scope,
    ...getAccessGroupRegistrationValues({ path }),
  });

  const withinScopeAndAccessGroup = createRegistration({
    name: 'within-scope-and-access-group',
    scope: machineUserScope,
    path: machineUserAccessGroupPath,
  });
  const withinScopeOnly = createRegistration({
    name: 'within-scope-only',
    scope: machineUserScope,
    path: otherAccessGroupPath,
  });
  const withinAccessGroupOnly = createRegistration({
    name: 'within-access-group-only',
    scope: DebugScope.Kisumu,
    path: machineUserAccessGroupPath,
  });

  let apiKey: string;

  beforeAll(async () => {
    await resetDB({ seedScript: SeedScript.safaricomProgram });
    const adminAccessToken = await getAccessToken();

    await patchProgram(programId, { enableScope: true }, adminAccessToken);
    await setupAccessGroupLevels({
      programId,
      paths: [machineUserAccessGroupPath, otherAccessGroupPath],
      accessToken: adminAccessToken,
    });
    const importResponse = await importRegistrations(
      programId,
      [withinScopeAndAccessGroup, withinScopeOnly, withinAccessGroupOnly],
      adminAccessToken,
    );
    if (importResponse.status !== HttpStatus.CREATED) {
      throw new Error(
        `Failed to import registrations: ${importResponse.status} - ${JSON.stringify(importResponse.body)}`,
      );
    }

    const { body: machineUser } = await getServer()
      .post('/users/machine-users')
      .set('Cookie', [adminAccessToken])
      .send({ username: 'restricted-machine-user' });
    await assignUserToProgram({
      programId,
      userId: machineUser.id,
      roles: [DefaultUserRole.View],
      scope: machineUserScope,
      accessGroups: getAccessGroupAssignments({
        path: machineUserAccessGroupPath,
      }),
      adminAccessToken,
    });
    apiKey = machineUser.apiKey;
  });

  it('only returns registrations that are within both the scope and the access group of the machine user', async () => {
    // Act
    const response = await getServer()
      .get(`/programs/${programId}/registrations`)
      .set(API_KEY_HEADER_NAME, apiKey)
      .query({ limit: 100 });

    // Assert
    expect(response.status).toBe(HttpStatus.OK);
    const referenceIds = response.body.data.map(
      ({ referenceId }: { referenceId: string }) => referenceId,
    );
    expect(referenceIds).toEqual([withinScopeAndAccessGroup.referenceId]);
  });

  it.each([
    { description: 'its scope', registration: withinAccessGroupOnly },
    { description: 'its access group', registration: withinScopeOnly },
  ])(
    'does not give access to a single registration outside $description',
    async ({ registration }) => {
      // Act
      const response = await getServer()
        .get(`/programs/${programId}/registrations`)
        .set(API_KEY_HEADER_NAME, apiKey)
        .query({ 'filter.referenceId': `$eq:${registration.referenceId}` });

      // Assert
      expect(response.status).toBe(HttpStatus.OK);
      expect(response.body.data).toEqual([]);
    },
  );
});
