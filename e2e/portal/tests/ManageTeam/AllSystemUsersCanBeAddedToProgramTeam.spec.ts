import { ProgramSettingsRoutes } from '@121-portal/app/app-routes.const';
import { SeedScript } from '@121-service/src/scripts/enum/seed-script.enum';
import {
  getAccessToken,
  getServer,
  removeProgramAssignment,
} from '@121-service/test/helpers/utility.helper';

import { customSharedFixture as test } from '@121-e2e/portal/fixtures/fixture';

const machineUsername = 'espo-connector';
const expectedAssignedUsers = ['admin@example.org'];
const expectedAvailablesystemUsers = [
  machineUsername,
  'program-admin@example.org',
  'view-user@example.org',
  'kobo+registration_country@example.org',
  'kobo+validation_country@example.org',
  'cva-manager@example.org',
  'cva-officer@example.org',
  'finance-manager@example.org',
  'finance-officer@example.org',
  'view-no-pii@example.org',
];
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
  await getServer()
    .post('/users/machine-users')
    .set('Cookie', [accessToken])
    .send({ username: machineUsername });
});

test('All system-users are available to be added to a "program team"', async ({
  programTeamPage,
}) => {
  await test.step('Select program and navigate to Manage team', async () => {
    await programTeamPage.goToSettingsSectionByProgramId({
      programId: programIdWesteros,
      section: ProgramSettingsRoutes.ProgramTeam,
    });
  });

  await test.step('Validate assigned users are visible', async () => {
    await programTeamPage.validateAssignedTeamMembers(expectedAssignedUsers);
  });

  await test.step('Validate available system users are visible', async () => {
    await programTeamPage.openAddUserForm();
    await programTeamPage.validateAvailableSystemUsers(
      expectedAvailablesystemUsers,
    );
  });
});
