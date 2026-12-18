/// <reference types="@angular/localize" />

import { isDevMode } from '@angular/core';
import { bootstrapApplication } from '@angular/platform-browser';

import { AppComponent } from '~/app.component';
import { getAppConfig } from '~/app.config';
import { registerChartDefaults } from '~/utils/chart';
import {
  changeLocale,
  getLocaleForInitialization,
  loadLocaleData,
} from '~/utils/locale';
import { environment } from '~environment';

const main = async () => {
  registerChartDefaults();

  const localeInitialization = getLocaleForInitialization({
    defaultLocale: environment.defaultLocale,
    urlLocale: window.location.pathname.split('/')[1],
    isDevMode: isDevMode(),
  });

  if (localeInitialization.localeIsOutOfSyncWithUrl) {
    // Local storage locale takes precedence over locale in URL - even when the user has never visited the site before.
    // This facilitates copy-pasting of URLs between colleagues with different locales
    // But it also means that the only way to change language is via the language dropdown
    const locale = localeInitialization.localStorageLocale;
    console.log(`Redirecting user to their preferred locale: ${locale}`);
    changeLocale(locale);
    return;
  }

  await loadLocaleData({ locale: localeInitialization.locale });

  await bootstrapApplication(
    AppComponent,
    getAppConfig(localeInitialization.locale),
  );
};

void main();
