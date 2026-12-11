import { ProgramSettingsRoutes } from '@121-portal/app/app-routes.const';
import { SeedScript } from '@121-service/src/scripts/enum/seed-script.enum';
import { programIdWesteros } from '@121-service/test/registrations/pagination/pagination-data';

import { customSharedFixture as test } from '@121-e2e/portal/fixtures/fixture';

const expectedAssignedUsers = [
  'admin@example.org',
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

test.beforeEach(async ({ resetDBAndSeedRegistrations }) => {
  await resetDBAndSeedRegistrations({
    seedScript: SeedScript.testMultiple,
    skipSeedRegistrations: true,
  });
});

test('All users assigned to the program should be visible', async ({
  programTeamPage,
  basePage,
}) => {
  await test.step('Select program and navigate to Manage team', async () => {
    await basePage.goToSettingsSectionByProgramId({
      programId: programIdWesteros,
      section: ProgramSettingsRoutes.ProgramTeam,
    });
  });

  await test.step('Validate assigned users are visible', async () => {
    await programTeamPage.validateAssignedTeamMembers(expectedAssignedUsers);
  });
});
