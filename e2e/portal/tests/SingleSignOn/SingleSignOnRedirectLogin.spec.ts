import { expect, Page, test } from '@playwright/test';

import {
  CURRENT_USER_PATH,
  fake121Service,
  singleSignOnUser,
} from '@121-e2e/portal/helpers/fake-121-service.helper';
import {
  FAKE_ACCESS_TOKEN,
  fakeIdentityProvider,
} from '@121-e2e/portal/helpers/fake-identity-provider.helper';
import BasePage from '@121-e2e/portal/pages/BasePage';
import LoginPage from '@121-e2e/portal/pages/LoginPage';

// These tests need a Portal that is built with single sign-on enabled, see: e2e/README.md

const USERNAME = singleSignOnUser.username;
const PORTAL_USER_LOCAL_STORAGE_KEY = 'logged-in-user-portalicious';
const HOME_PAGE_URL = /\/en-GB\/programs$/;
const LOGIN_PAGE_URL = /\/en-GB\/login/;

const logIn = async ({
  page,
  loginUrl = '/en-GB/login',
}: {
  page: Page;
  loginUrl?: string;
}): Promise<void> => {
  const loginPage = new LoginPage(page);

  await page.goto(loginUrl);
  await loginPage.usernameInput.fill(USERNAME);
  await loginPage.loginButton.click();
};

const getPortalUser = async ({ page }: { page: Page }): Promise<unknown> => {
  const portalUser = await page.localStorage.getItem(
    PORTAL_USER_LOCAL_STORAGE_KEY,
  );

  if (!portalUser) {
    return null;
  }

  return JSON.parse(portalUser);
};

test.describe('Log in with single sign-on as a user that is known in the 121-service', () => {
  let apiRequests: Awaited<ReturnType<typeof fake121Service>>;

  test.beforeEach(async ({ context }) => {
    await fakeIdentityProvider({ context, username: USERNAME });
    apiRequests = await fake121Service({
      context,
      currentUser: singleSignOnUser,
    });
  });

  test('Log in from the login page ends on the home page', async ({ page }) => {
    await test.step('Log in with an e-mail address', async () => {
      await logIn({ page });
    });

    await test.step('Validate the user is logged in on the home page', async () => {
      await expect(page).toHaveURL(HOME_PAGE_URL);
      expect(await getPortalUser({ page })).toMatchObject({
        username: USERNAME,
        isEntraUser: true,
      });
    });
  });

  test('Log in with a return URL ends on that URL', async ({ page }) => {
    await test.step('Log in from a login page with a return URL', async () => {
      await logIn({ page, loginUrl: '/en-GB/login?returnUrl=%2Fusers' });
    });

    await test.step('Validate the user is on the return URL', async () => {
      await expect(page).toHaveURL(/\/en-GB\/users$/);
    });
  });

  test('Requests to the 121-service carry the access token', async ({
    page,
  }) => {
    await test.step('Log in with an e-mail address', async () => {
      await logIn({ page });
      await expect(page).toHaveURL(HOME_PAGE_URL);
    });

    await test.step('Validate every request to the 121-service has the access token', async () => {
      expect(apiRequests.length).toBeGreaterThan(0);

      for (const apiRequest of apiRequests) {
        expect(apiRequest.authorization).toBe(`Bearer ${FAKE_ACCESS_TOKEN}`);
      }
    });
  });

  test('No authentication response is left in the address bar or session storage after logging in', async ({
    page,
  }) => {
    await test.step('Log in with an e-mail address', async () => {
      await logIn({ page });
      await expect(page).toHaveURL(HOME_PAGE_URL);
    });

    await test.step('Validate no authentication response is left behind', async () => {
      const sessionStorageItems = await page.sessionStorage.items();

      expect(new URL(page.url()).hash).toBe('');
      expect(sessionStorageItems).toEqual([]);
    });
  });

  test('Reloading the page keeps the user logged in', async ({ page }) => {
    await test.step('Log in with an e-mail address', async () => {
      await logIn({ page });
      await expect(page).toHaveURL(HOME_PAGE_URL);
    });

    await test.step('Reload the page', async () => {
      await page.reload();
    });

    await test.step('Validate the user is still logged in on the home page', async () => {
      const basePage = new BasePage(page);

      await expect(basePage.accountDropdown).toBeVisible();
      await expect(page).toHaveURL(HOME_PAGE_URL);
    });
  });

  test('Reopening the browser requires logging in again and returns to the same page', async ({
    context,
    page,
  }) => {
    await test.step('Log in with an e-mail address', async () => {
      await logIn({ page });
      await expect(page).toHaveURL(HOME_PAGE_URL);
    });

    await test.step('Close and reopen the browser', async () => {
      // Closing the browser removes session cookies, which ends the single sign-on session.
      // The user that the Portal stored itself survives.
      await context.clearCookies();
      await page.reload();
    });

    await test.step('Validate the user is sent to the login page with a return URL', async () => {
      await expect(page).toHaveURL(/\/en-GB\/login\?returnUrl=%2Fprograms$/);
      expect(await getPortalUser({ page })).toBeNull();
    });
  });

  test('Log out in one tab sends another tab to the login page', async ({
    context,
    page,
  }) => {
    const otherTab = await context.newPage();

    await test.step('Log in with an e-mail address', async () => {
      await logIn({ page });
      await expect(page).toHaveURL(HOME_PAGE_URL);
    });

    await test.step('Open the Portal in another tab', async () => {
      const basePage = new BasePage(otherTab);

      await otherTab.goto('/en-GB/programs');
      await expect(basePage.accountDropdown).toBeVisible();
    });

    await test.step('Log out in the first tab', async () => {
      const basePage = new BasePage(page);

      await basePage.selectAccountOption('Logout');
    });

    await test.step('Validate the other tab is sent to the login page with a return URL', async () => {
      await expect(otherTab).toHaveURL(
        /\/en-GB\/login\?returnUrl=%2Fprograms$/,
      );
    });
  });

  test('Log out ends on the login page', async ({ page }) => {
    await test.step('Log in with an e-mail address', async () => {
      await logIn({ page });
      await expect(page).toHaveURL(HOME_PAGE_URL);
    });

    await test.step('Log out via the account menu', async () => {
      const basePage = new BasePage(page);

      await basePage.selectAccountOption('Logout');
    });

    await test.step('Validate the user is logged out on the login page', async () => {
      const loginPage = new LoginPage(page);

      await expect(page).toHaveURL(LOGIN_PAGE_URL);
      await expect(loginPage.loginButton).toBeVisible();
      expect(await getPortalUser({ page })).toBeNull();
    });
  });
});

test.describe('Log in with single sign-on as a user that is unknown in the 121-service', () => {
  let apiRequests: Awaited<ReturnType<typeof fake121Service>>;

  test.beforeEach(async ({ context }) => {
    await fakeIdentityProvider({ context, username: USERNAME });
    apiRequests = await fake121Service({ context, currentUser: null });
  });

  test('Log in ends on the login page without a logged-in user', async ({
    page,
  }) => {
    await test.step('Log in with an e-mail address', async () => {
      await logIn({ page });
    });

    await test.step('Validate the user is back on the login page and not logged in', async () => {
      const loginPage = new LoginPage(page);

      // The login page is also where the test starts, so first wait until the 121-service rejected the user
      await expect
        .poll(() => apiRequests.map((apiRequest) => apiRequest.path))
        .toContain(CURRENT_USER_PATH);
      await expect(page).toHaveURL(LOGIN_PAGE_URL);
      await expect(loginPage.loginButton).toBeVisible();
      expect(await getPortalUser({ page })).toBeNull();
    });
  });
});
