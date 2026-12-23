# E2E testing suite <!-- omit from toc -->

> [!NOTE]
> This documentation is about the "E2E Playwright test suite" _only_;
> For other testing, see the [root-README](../README.md#testing).

## Table of Contents <!-- omit from toc -->

- [Installation](#installation)
  - [Install E2E-test dependencies](#install-e2e-test-dependencies)
  - [Set necessary Environment-variables](#set-necessary-environment-variables)
- [Running tests](#running-tests)
  - [Using the command-line](#using-the-command-line)
  - [Single sign-on tests](#single-sign-on-tests)
  - [Flaky tests](#flaky-tests)
  - [Using the VS Code-extension](#using-the-vs-code-extension)
- [Fixtures](#fixtures)
  - [What are fixtures in Playwright?](#what-are-fixtures-in-playwright)
  - [Where can we use fixtures?](#where-can-we-use-fixtures)
  - [How to use fixtures?](#how-to-use-fixtures)
- [Tests and Page Object Model (POM)](#tests-and-page-object-model-pom)
  - [What is Page Object Model (POM)?](#what-is-page-object-model-pom)
  - [Benefits of Using POM](#benefits-of-using-pom)
  - [Implementing POM](#implementing-pom)
- [Writing Tests](#writing-tests)
  - [Example Test](#example-test)
  - [Best Practices](#best-practices)
    - [Performance best practices](#performance-best-practices)
  - [Common Issues and Troubleshooting](#common-issues-and-troubleshooting)

---

## Installation

Clone the repository and run local Docker environment following the general [installation-documentation](../README.md#getting-started).

### Install E2E-test dependencies

From the `./e2e`-folder, run:

```shell
npm install && npx playwright install
```

### Set necessary Environment-variables

See the "Testing only"-section at the end of the [`services/.env.example`](../services/.env.example)-file.

Make sure to fill in all relevant variables in your local `services/.env`-file.

## Running tests

Before running the tests, make sure the local environment is running.

Run, from the repository-root: `npm run start:services`

The interface(s) need to be run in _production_-mode.

Run, from the repository-root: `npm run start:portal:e2e`

### Using the command-line

```shell
npm test
```

Or run them in "headed" mode (you can see the browser)

```shell
npm test -- --headed
```

Extra options:

- To run only specific test files, you can can run `npm test <substringMatchingFilename>`
- To update snapshot files: `npm run test:update-snapshots`
- To combine the 2 options above: `npm run test:update-snapshots:specific <substringMatchingFilename>`

### Single sign-on tests

The tests in [`portal/tests/SingleSignOn/`](./portal/tests/SingleSignOn/) run the real single sign-on code of the Portal against a faked identity provider and a faked 121-service. They do not need Azure Entra or the local services, but they do need a Portal that is built with single sign-on enabled and that allows being embedded on Twilio Flex. Those are build-time settings, so they are not part of `npm test` and have their own configuration.

- `SingleSignOnRedirectLogin.spec.ts` covers the Portal opened directly: logging in and out with a redirect to Microsoft.
- `SingleSignOnEmbeddedLogin.spec.ts` covers the Portal in an iframe on another website: logging in with a pop-up and the relay page, and logging out without one.

Build and serve the Portal with single sign-on enabled, from the `./interfaces/portal`-folder. The IDs can be any GUID:

```shell
NG_PRODUCTION=true \
NG_URL_121_SERVICE_API=http://localhost:3000/api \
USE_SSO_AZURE_ENTRA=true \
USE_IN_TWILIO_FLEX_IFRAME=true \
AZURE_ENTRA_CLIENT_ID=11111111-1111-4111-8111-111111111111 \
AZURE_ENTRA_TENANT_ID=22222222-2222-4222-8222-222222222222 \
AZURE_ENTRA_URL=https://login.microsoftonline.com \
npm run start:debug-production
```

Then run, from the `./e2e`-folder:

```shell
npm run test:single-sign-on
```

Afterwards, rebuild the Portal without these variables before running the other tests.

### Flaky tests

Flaky tests can be hard to find, reproduce and debug. But you can try to reproduce it by using the following command:

```shell
npm run test:find-flaky <substringMatchingFilename>
```

This hunts for flaky tests by running each test 30 times, stops as soon as flakiness is detected, and keeps a trace of the failing run for debugging. It will also open the report after a failed run.

Another great tip for finding difficult edge cases is [CPU throttling](https://charpeni.com/blog/how-to-easily-reproduce-a-flaky-test-in-playwright)

```ts
test.beforeEach(async ({page }) => {
  const context = page.context();
  const cdpSession = await context.newCDPSession(page);
  await cdpSession.send('Emulation.setCPUThrottlingRate', { rate: 6 });
)
```

### Using the VS Code-extension

Use the built-in runner of the VS Code-extension: [`#ms-playwright.playwright`](https://marketplace.visualstudio.com/items?itemName=ms-playwright.playwright)

![Screenshot of Playwright-extension in VS Code](https://github.com/microsoft/playwright/assets/13063165/348e18ff-f819-4caa-8f7e-f16c20724f56)

---

## Fixtures

### What are fixtures in Playwright?

Fixtures are reusable setup code that automatically prepares your test environment before each test runs. They provide:

- **Isolation**: Each test gets a fresh, independent environment
- **Reusability**: Common setup logic is defined once and shared across tests
- **Clean organization**: Tests are grouped by their purpose rather than their setup requirements
- **Automatic cleanup**: Teardown happens automatically after each test

Instead of manually logging in or creating test data in every test, you declare "I need an authenticated page" and Playwright handles the setup and cleanup for you.

### Where can we use fixtures?

Fixtures are useful whenever you need consistent test setup, including:

- **Authentication state**: Pre-authenticated sessions or user contexts
- **Test data**: Database resets, seed data, or mock data
- **Custom page objects**: Commonly used page object model instances
- **API mocking**: Pre-configured API interceptors or mock responses
- **Navigation**: Automatic routing to specific pages or application states

**Example scenario**: If multiple tests require both `paymentPage` and `paymentsPage` objects to test payment flows, create a fixture instead of importing and initializing these objects in each test individually.

### How to use fixtures?

**1. Import fixtures from your project:**

```typescript
import { test } from '@121-e2e/portal/fixtures/fixture';
```

**2. Use fixtures as test parameters:**

Declare the fixtures you need as parameters in your test function. Playwright will automatically provide them:

```typescript
test('Do successful payment for FSP: CBE', async ({
  page,
  paymentPage,
  paymentsPage,
}) => {
  await paymentsPage.createPayment({});
  await page.waitForURL((url) =>
    url.pathname.endsWith(`/program/${programIdCbe}/payments/1`),
  );
  await paymentPage.approvePayment();
});
```

Fixtures work the same way as Playwright's built-in fixtures like `page`, `context`, and `browser`.

## Tests and Page Object Model (POM)

### What is Page Object Model (POM)?

The Page Object Model is a design pattern that creates an object repository for storing all web elements. It acts as an interface for interacting with web pages in your test scripts. This pattern helps to keep the code clean and readable by separating the test logic from the details of the UI elements.

### Benefits of Using POM

- **Improved Test Maintenance**: Changes in the UI require updates only in the page objects, not in the test scripts.
- **Code Reusability**: Page objects can be reused across multiple tests.
- **Separation of Concerns**: Separates the test logic from the UI logic, making the code easier to understand and maintain.

### Implementing POM

Page Classes
Create a page class for each page representing different module and/ or functionality in your application. Here is an example of how you can structure your programOverviewPage class:

```ts
import { Locator, expect } from '@playwright/test';
import { Page } from 'playwright';

class programOverviewPage {
  readonly page: Page;
  readonly programCard: Locator;

  constructor(page: Page) {
    this.page = page;
    this.programCard = this.page.getByTestId('program-list-component-card');
  }

  async navigateToProgramme(programName: string) {
    await this.programCard.filter({ hasText: programName }).click();
  }
}

export default programOverviewPage;
```

## Writing Tests

### Example Test

Here is a simple example of writing a test using the POM structure:

```ts
import { customSharedFixture as test } from '@121-e2e/portal/fixtures/fixture';
import NLRCProgram from '@121-service/src/seed-data/program/program-nlrc-ocw.json';
import { SeedScript } from '@121-service/src/scripts/enum/seed-script.enum';
import { seedPaidRegistrations } from '@121-service/test/helpers/registration.helper';
import { resetDB } from '@121-service/test/helpers/utility.helper';
import { registrationsOCW } from '@121-service/test/registrations/pagination/pagination-data';
import { test } from '@playwright/test';

test.beforeEach(async ({ loginPage }) => {
  await resetDB({ seedScript: SeedScript.nlrcMultiple });
  const programIdOCW = 3;
  const OcwProgramId = programIdOCW;

  await seedPaidRegistrations({
    registrations: registrationsOCW,
    programId: OcwProgramId,
  });

  // Login
  await loginPage.loginAsAdmin();
});

test('Navigate to programme', async ({ programOverviewPage }) => {
  await test.step('Should open PAs for registration', async () => {
    await programOverviewPage.navigateToProgramme('NLRC OCW Program');
  });
});
```

### Best Practices

- **Keep Tests Independent**: Each test should be able to run independently of others.
- **Use Meaningful Names**: Name your page objects and methods clearly to reflect their purpose.
- **Avoid Hardcoding**: Use variables and configuration files (like translation file) to manage test data.

#### Performance best practices

E2E tests can get quite slow so it's important to re-use state as much as practical. If you're writing a bunch of tests and they (can) rely on the same application state and don't change that state you should write your test code in the following way for the sake of performance.

- group your tests (either by file or otherwise)
- arrange/prepare the application state, this can be a step that takes a lot of time
- make sure this arrange/prepare step happens **only once** for this group (see example below)
- write the tests in this group so they reuse the prepared application state and **don't** change it

An example:

```typescript
let page: Page;

test.beforeAll(async ({ browser }) => {
  page = await browser.newPage();
  // Do slow/expensive setup here
  expensiveSetup(page);
});

test('foo === foo', async () => {
  // Reuse the page object instantiated in beforeAll
  expect(page.foo).toBe('foo');
});

test('qux === qux', async () => {
  // Reuse the page object instantiated in beforeAll
  expect(page.qux).toBe('qux');
});

test('bar === bar', async () => {
  // Reuse the page object instantiated in beforeAll
  expect(page.bar).toBe('bar');
});
```

### Common Issues and Troubleshooting

- **Element Not Found**: Ensure the selectors in your page objects are correct, unique and are loaded in DOM.
- **Timeouts**: Increase the default timeout if elements take longer to load.
- **Test Flakiness**: Use wait methods to handle dynamic content and animations.

For extended documentation see: <https://playwright.dev/docs/getting-started-vscode>
