import { expect, Frame, Page, test } from '@playwright/test';

import {
  fake121Service,
  singleSignOnUser,
} from '@121-e2e/portal/helpers/fake-121-service.helper';
import { fakeIdentityProvider } from '@121-e2e/portal/helpers/fake-identity-provider.helper';

// These tests need a Portal that is built with single sign-on enabled and that allows being embedded on Twilio Flex, see: e2e/README.md
// They cover the Portal inside an iframe on another website, where logging in goes through a pop-up and the relay page, and logging out does not sign the user out at Microsoft.

const USERNAME = singleSignOnUser.username;
const EMBEDDING_WEBSITE_URL = 'https://flex.twilio.com/';
const HOME_PAGE_URL = /\/en-GB\/programs$/;
const LOGIN_PAGE_URL = /\/en-GB\/login$/;
const RELAY_PAGE_URL = /\/en-GB\/auth\/relay\.html/;

const getPortalFrame = ({ page }: { page: Page }): Frame => {
  const portalFrame = page
    .frames()
    .find((frame) => frame.parentFrame() !== null);

  if (!portalFrame) {
    throw new Error('The embedding website has no iframe with the Portal');
  }

  return portalFrame;
};

const openEmbeddedPortal = async ({
  page,
  baseURL,
}: {
  page: Page;
  baseURL: string | undefined;
}): Promise<void> => {
  await page.route(`${EMBEDDING_WEBSITE_URL}**`, async (route) => {
    await route.fulfill({
      contentType: 'text/html',
      body: `<!doctype html><title>Embedding website</title><iframe title="121 Portal" src="${baseURL}/en-GB/login" width="1200" height="800"></iframe>`,
    });
  });

  await page.goto(EMBEDDING_WEBSITE_URL);
};

// The pop-up shows the relay page, where the user has to continue; it closes itself when Microsoft is done.
const continueInPopup = async ({
  page,
  openPopup,
}: {
  page: Page;
  openPopup: () => Promise<void>;
}): Promise<void> => {
  const popupOpened = page.waitForEvent('popup');
  await openPopup();
  const popup = await popupOpened;

  await popup.waitForURL(RELAY_PAGE_URL);
  const popupClosed = popup.waitForEvent('close');
  await popup.getByRole('button', { name: 'Continue' }).click();
  await popupClosed;
};

const logIn = async ({ page }: { page: Page }): Promise<void> => {
  const portalFrame = getPortalFrame({ page });

  await portalFrame.getByLabel('E-mail').fill(USERNAME);
  await continueInPopup({
    page,
    openPopup: async () => {
      await portalFrame
        .getByRole('button', { name: 'Log in', exact: true })
        .click();
    },
  });
};

test.beforeEach(async ({ context, page, baseURL }) => {
  await fakeIdentityProvider({ context, username: USERNAME });
  await fake121Service({ context, currentUser: singleSignOnUser });
  await openEmbeddedPortal({ page, baseURL });
});

test('Log in from an embedded Portal goes through a pop-up and ends on the home page', async ({
  context,
  page,
}) => {
  await test.step('Log in with an e-mail address and continue in the pop-up', async () => {
    await logIn({ page });
  });

  await test.step('Validate the embedded Portal is logged in and all pop-ups are closed', async () => {
    const portalFrame = getPortalFrame({ page });

    await expect(
      portalFrame.getByRole('button', { name: 'Account' }),
    ).toBeVisible();
    expect(portalFrame.url()).toMatch(HOME_PAGE_URL);
    expect(context.pages()).toHaveLength(1);
    expect(page.url()).toBe(EMBEDDING_WEBSITE_URL);
  });
});

test('Log out from an embedded Portal ends on the login page without a pop-up', async ({
  context,
  page,
}) => {
  await test.step('Log in with an e-mail address and continue in the pop-up', async () => {
    await logIn({ page });
  });

  await test.step('Log out via the account menu', async () => {
    const portalFrame = getPortalFrame({ page });

    await portalFrame.getByRole('button', { name: 'Account' }).click();
    await portalFrame.getByRole('menuitem', { name: 'Logout' }).click();
  });

  await test.step('Validate the embedded Portal shows the login page and no pop-up is opened', async () => {
    const portalFrame = getPortalFrame({ page });

    await expect(
      portalFrame.getByRole('button', { name: 'Log in', exact: true }),
    ).toBeVisible();
    expect(portalFrame.url()).toMatch(LOGIN_PAGE_URL);
    expect(context.pages()).toHaveLength(1);
    expect(page.url()).toBe(EMBEDDING_WEBSITE_URL);
  });

  await test.step('Validate the user stays logged out after reloading the embedding website', async () => {
    await page.reload();
    const portalFrame = getPortalFrame({ page });

    await expect(
      portalFrame.getByRole('button', { name: 'Log in', exact: true }),
    ).toBeVisible();
  });
});
