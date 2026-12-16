import { defineConfig } from '@playwright/test';

import baseConfig from './playwright.config';

// The single sign-on tests need a Portal that is built with single sign-on enabled, see: e2e/README.md
export default defineConfig({
  ...baseConfig,
  testIgnore: [],
  testMatch: '**/SingleSignOn/**/*.spec.ts',
});
