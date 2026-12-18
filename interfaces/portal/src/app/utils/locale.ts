import { UILanguage } from '@121-service/src/shared/enum/ui-language.enum';
import { Language } from '@121-service/src/shared/types/language.type';
import { isStringEnumValue } from '@121-service/src/utils/is-string-enum-value.helper';

import { getLinguonym } from '~/utils/get-linguonym';
import { environment } from '~environment';

/**
 * "locale" in this file always refers to Angular locale IDs, e.g. "en-GB",
 * "fr", "nl", etc.
 *
 * We convert these into UILanguage values where we communicate through the
 * browser or emails we send to users of the portal.
 *
 * Registrations have a preferredLanguage field which we do **not** convert to
 * UILanguage values.
 */

// TODO: rename this to selectedLocale. Will require a migration.
const LOCAL_STORAGE_LOCALE_KEY = 'preferredLanguage';

// NOTE: Make sure to align these languages with ALL_AVAILABLE_LOCALES in '_all_available-locales.mjs'
export enum Locale {
  /* eslint-disable @typescript-eslint/prefer-literal-enum-member -- emphasize the relationship between this enum and UILanguage */
  ar = UILanguage.ar,
  en = 'en-GB', // this has to be en-GB otherwise angular locale stuff doesn't work
  es = UILanguage.es,
  fr = UILanguage.fr,
  nl = UILanguage.nl,
  sk = UILanguage.sk,
  sv = UILanguage.sv,
  /* eslint-enable @typescript-eslint/prefer-literal-enum-member -- emphasize the relationship between this enum and UILanguage */
}

const localeToUILanguageMap: Record<Locale, UILanguage> = {
  [Locale.ar]: UILanguage.ar,
  [Locale.en]: UILanguage.en,
  [Locale.es]: UILanguage.es,
  [Locale.fr]: UILanguage.fr,
  [Locale.nl]: UILanguage.nl,
  [Locale.sk]: UILanguage.sk,
  [Locale.sv]: UILanguage.sv,
};

export const getLocaleLabel = (locale: Locale): string => {
  const uiLanguage = getUILanguageFromLocale(locale);
  return getLinguonym({
    languageToDisplayNameOf: uiLanguage,
    languageToShowNameIn: uiLanguage,
  });
};

export const getEnvironmentLocales = () =>
  environment.locales
    .split(',')
    .map((locale) => locale.trim())
    .filter(isValidLocale);

const getAvailableUILanguageCodes = () =>
  getEnvironmentLocales().map((locale) => getUILanguageFromLocale(locale));

export const isSupportedUILanguage = (language: Language) =>
  getAvailableUILanguageCodes().some((uiLanguage) => uiLanguage === language);

/**
 * @param {string} locale - Angular locale id
 * @return {string} UILanguage
 */
export const getUILanguageFromLocale = (locale: Locale): UILanguage =>
  localeToUILanguageMap[locale];

const isValidLocale = (locale: string): locale is Locale =>
  isStringEnumValue(Locale, locale);

export const getStoredLocale = (): Locale | undefined => {
  const locale = localStorage.getItem(LOCAL_STORAGE_LOCALE_KEY);

  if (locale === UILanguage.en) {
    return Locale.en;
  }

  if (locale && isValidLocale(locale)) {
    return locale;
  }

  return undefined;
};

export const loadLocaleData = async ({ locale }: { locale: Locale }) => {
  switch (locale) {
    case Locale.ar:
      await import('@angular/common/locales/global/ar');
      break;
    case Locale.en:
      await import('@angular/common/locales/global/en-GB');
      break;
    case Locale.es:
      await import('@angular/common/locales/global/es');
      break;
    case Locale.fr:
      await import('@angular/common/locales/global/fr');
      break;
    case Locale.nl:
      await import('@angular/common/locales/global/nl');
      break;
    case Locale.sk:
      await import('@angular/common/locales/global/sk');
      break;
    case Locale.sv:
      await import('@angular/common/locales/global/sv');
      break;
  }
};

export const getLocaleForInitialization = ({
  defaultLocale,
  urlLocale,
  isDevMode = false,
}: {
  defaultLocale: string;
  urlLocale: string;
  isDevMode?: boolean;
}):
  | {
      locale: Locale;
      localeIsOutOfSyncWithUrl?: false;
    }
  | {
      localStorageLocale: Locale;
      localeIsOutOfSyncWithUrl: true;
    } => {
  if (!isValidLocale(defaultLocale)) {
    // This should never happen, but it could be set incorrectly in ENV variables
    throw new Error(
      `Invalid default locale "${defaultLocale}" found in environment.`,
    );
  }

  if (isDevMode) {
    return { locale: defaultLocale };
  }

  if (!isValidLocale(urlLocale)) {
    // This should never happen, as the server cannot serve a page with an invalid locale
    // Mainly throwing this error to make TS know that urlLocale is a valid Locale from now on
    throw new Error(
      `Invalid locale "${urlLocale}" found in URL: ${window.location.pathname}`,
    );
  }

  const localStorageLocale =
    localStorage.getItem(LOCAL_STORAGE_LOCALE_KEY) ?? defaultLocale;

  if (!isValidLocale(localStorageLocale)) {
    // This in theory should never happen
    // But to be on the safe side, we revert to locale in URL
    localStorage.setItem(LOCAL_STORAGE_LOCALE_KEY, urlLocale);
    return { locale: urlLocale };
  }

  if (urlLocale !== localStorageLocale) {
    return {
      localStorageLocale,
      localeIsOutOfSyncWithUrl: true,
    };
  }

  return { locale: localStorageLocale };
};

/**
 * Changes the locale in localStorage and redirects to the URL with the desired
 * locale.
 *
 * @param {string} desiredLocale - Angular locale id
 */
export const changeLocale = (desiredLocale: Locale): void => {
  // persist locale in locale storage
  localStorage.setItem(LOCAL_STORAGE_LOCALE_KEY, desiredLocale);

  // redirect to desired locale
  const pathnameArray = window.location.pathname.split('/');
  pathnameArray[1] = desiredLocale;
  window.location.pathname = pathnameArray.join('/');
};

export const getUserPreferredUILanguage = () => {
  // Check if the environment's default locale is valid and use it as fallback if necessary, or fall back to hard-coded Locale.en
  const fallback = isStringEnumValue(UILanguage, environment.defaultLocale)
    ? environment.defaultLocale
    : UILanguage.en;

  const preferredLocale = localStorage.getItem(LOCAL_STORAGE_LOCALE_KEY);

  if (preferredLocale && isStringEnumValue(UILanguage, preferredLocale)) {
    return preferredLocale;
  }

  return fallback;
};
