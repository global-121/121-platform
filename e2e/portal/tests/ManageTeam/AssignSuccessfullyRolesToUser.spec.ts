import { ProgramSettingsRoutes } from '@121-portal/app/app-routes.const';
import { SeedScript } from '@121-service/src/scripts/enum/seed-script.enum';
import {
  getAccessToken,
  removeProgramAssignment,
} from '@121-service/test/helpers/utility.helper';

import { customSharedFixture as test } from '@121-e2e/portal/fixtures/fixture';

const expectedAssignedUsers = ['admin@example.org', 'cva-officer@example.org'];
const userSearchPhrase = 'cva-officer';
const userFullEmail = 'cva-officer@example.org';
const userRole = 'Only CREATE registrations';
const programIdWesteros = 2;

test.beforeEach(async ({ resetDBAndSeedRegistrations }) => {
  await resetDBAndSeedRegistrations({
    seedScript: SeedScript.testMultiple,
    skipSeedRegistrations: true,
  });
  // Get access token after DB reset to avoid race condition
  const accessToken = await getAccessToken();
  // remove assignments of all users except admin again, to create the context for this test
  for (let userId = 2; userId <= 10; userId++) {
    await removeProgramAssignment(programIdWesteros, userId, accessToken);
  }
});

test('Assign successfully roles to a user', async ({ programTeamPage }) => {
  await test.step('Select program and navigate to Manage team', async () => {
    await programTeamPage.goToSettingsSectionByProgramId({
      programId: programIdWesteros,
      section: ProgramSettingsRoutes.ProgramTeam,
    });
  });

  await test.step('Validate available system users are visible', async () => {
    await programTeamPage.openAddUserForm();
    await programTeamPage.addUserToTeam({
      userSearchPhrase,
      userEmail: userFullEmail,
      role: userRole,
    });
    await programTeamPage.validateToastMessageAndClose('User added');
    await programTeamPage.validateAssignedTeamMembers(expectedAssignedUsers);
  });
});
