import { expect } from '@playwright/test';

import { SeedScript } from '@121-service/src/scripts/enum/seed-script.enum';
import {
  programIdPV,
  registrationsPV,
} from '@121-service/test/registrations/pagination/pagination-data';

import { customSharedFixture as test } from '@121-e2e/portal/fixtures/fixture';

const programTitle = 'NLRC Direct Digital Aid Program (PV)';

// Arrange
test.describe('Validate basic navigation of the Portal', () => {
  test.beforeAll(async ({ onlyResetAndSeedRegistrations }) => {
    await onlyResetAndSeedRegistrations({
      seedScript: SeedScript.nlrcMultiple,
      registrations: registrationsPV,
      programId: programIdPV,
    });
  });

  test.beforeEach(async ({ page, login }) => {
    await login();
    await page.goto(`en-GB/program/${programIdPV}/registrations`);
  });

  test('Navigation from sidebar', async ({ page, programOverviewPage }) => {
    await programOverviewPage.goto('/');
    await programOverviewPage.navigateToPage('Users');
    await page.waitForURL((url) => url.pathname.startsWith('/en-GB/users'));

    await programOverviewPage.navigateToPage('User roles');
    await page.waitForURL((url) =>
      url.pathname.startsWith('/en-GB/user-roles'),
    );
  });

  test('Navigation from program header', async ({
    page,
    programOverviewPage,
    registrationsPage,
  }) => {
    await programOverviewPage.goto('/programs');
    await page.getByRole('link', { name: programTitle }).click();
    await page.waitForURL((url) =>
      url.pathname.startsWith(`/en-GB/program/${programIdPV}/registrations`),
    );
    await expect(programOverviewPage.logo).toHaveText(
      `121 Portal ${programTitle}`,
    );

    await registrationsPage.navigateToProgramPage('Monitoring');
    await page.waitForURL((url) =>
      url.pathname.startsWith(`/en-GB/program/${programIdPV}/monitoring`),
    );
  });

  test('Reload registrations page', async ({ page, registrationsPage }) => {
    await registrationsPage.goto('/programs');
    await page.getByRole('link', { name: programTitle }).click();
    await registrationsPage.waitForRows({
      expectedRowCount: registrationsPV.length,
    });
  });
});
