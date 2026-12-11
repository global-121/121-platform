import { ProgramSettingsRoutes } from '@121-portal/app/app-routes.const';
import { SeedScript } from '@121-service/src/scripts/enum/seed-script.enum';
import { programIdPV } from '@121-service/test/registrations/pagination/pagination-data';

import { customSharedFixture as test } from '@121-e2e/portal/fixtures/fixture';

test.beforeEach(async ({ resetDBAndSeedRegistrations }) => {
  await resetDBAndSeedRegistrations({
    seedScript: SeedScript.nlrcMultiple,
    skipSeedRegistrations: true,
    enableScopeForProgramId: programIdPV,
  });
});

test('"Scope" column should only be loaded when "enableScope": is set to true under the program configuration', async ({
  programTeamPage,
}) => {
  await test.step('Navigate to Manage team in PV program and validate scope column is hidden per configuration', async () => {
    await programTeamPage.goToSettingsSectionByProgramId({
      programId: programIdPV,
      section: ProgramSettingsRoutes.ProgramTeam,
    });
    await programTeamPage.validateScopeColumnIsVisible();
  });

  await test.step('Navigate to Manage team in OCW program and validate scope column is hidden per configuration', async () => {
    await programTeamPage.goToSettingsSectionByProgramId({
      programId: 3,
      section: ProgramSettingsRoutes.ProgramTeam,
    });
    await programTeamPage.validateScopeColumnIsHidden();
  });
});
