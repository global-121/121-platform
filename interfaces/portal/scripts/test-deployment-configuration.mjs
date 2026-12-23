/**
 * See the "Deployment"-section of the interfaces/README.md-file for more information.
 */

import {
  deepStrictEqual,
  doesNotMatch,
  equal,
  match,
  ok,
} from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import { hasExactToken } from './lib/csp.utils.mjs';
import { getOriginsFromUrlList, shouldBeEnabled } from './lib/env.utils.mjs';
import { parseMatomoConnectionString } from './lib/matomo.utils.mjs';
import { getRequiredTranslations } from './lib/translations.utils.mjs';

const swaConfig = JSON.parse(
  readFileSync(
    join(import.meta.dirname, '../staticwebapp.config.json'),
    'utf8',
  ),
);

const csp = swaConfig.globalHeaders['Content-Security-Policy'];

test('Deployment-configuration contains localized rewrite-routes', () => {
  const locales = ['en-GB', ...new Set(getRequiredTranslations())];

  for (const locale of locales) {
    const expectedRoute = `/${locale}/*`;
    const route = swaConfig.routes.find(
      ({ route: configuredRoute }) => configuredRoute === expectedRoute,
    );

    deepStrictEqual(route, {
      rewrite: `/${locale}/index.html`,
      route: expectedRoute,
    });
  }
});

test('Deployment-configuration contains a Content-Security-Policy', () => {
  ok(swaConfig.globalHeaders, 'Contains configuration for global HTTP Headers');
  ok(
    swaConfig.globalHeaders['Content-Security-Policy'],
    'Contains configuration of a Content-Security-Policy',
  );
});

test('Deployment-configuration contains the defaults of the Content-Security-Policy', () => {
  const defaults = [
    `default-src 'self'`,
    `connect-src 'self'`,
    `img-src blob: 'self'`,
    `object-src 'none'`,
    `style-src 'self' 'unsafe-inline'`,
  ];

  defaults.forEach((defaultDirective) =>
    match(csp, new RegExp(defaultDirective)),
  );
});

test('Content-Security-Policy configuration whether to allow tracking with ApplicationInsights', () => {
  const connectSrcCondition =
    /connect-src[^;]* https:\/\/\*\.in\.applicationinsights\.azure\.com/;

  if (process.env.APPLICATIONINSIGHTS_CONNECTION_STRING) {
    match(csp, connectSrcCondition);
  } else {
    doesNotMatch(csp, connectSrcCondition);
  }
});

test('Content-Security-Policy configuration for Azure Entra SSO', () => {
  const connectSrcCondition =
    /connect-src[^;]* https:\/\/login\.microsoftonline\.com/;
  const frameSrcCondition =
    /frame-src[^;]* https:\/\/login\.microsoftonline\.com/;

  if (shouldBeEnabled(process.env.USE_SSO_AZURE_ENTRA)) {
    match(csp, connectSrcCondition);
    match(csp, frameSrcCondition);
  } else {
    doesNotMatch(csp, connectSrcCondition);
    doesNotMatch(csp, frameSrcCondition);
  }
});

test('Content-Security-Policy configuration for loading as iframe in Twilio Flex', () => {
  const frameAncestorsCondition =
    /frame-ancestors[^;]* https:\/\/flex\.twilio\.com/;

  if (shouldBeEnabled(process.env.USE_IN_TWILIO_FLEX_IFRAME)) {
    match(csp, frameAncestorsCondition);
  } else {
    doesNotMatch(csp, frameAncestorsCondition);
  }
});

test('Content-Security-Policy configuration for loading as iframe in AWS Connect', () => {
  if (process.env.AWS_CONNECT_IFRAME_URL) {
    const awsConnectOrigins = getOriginsFromUrlList(
      process.env.AWS_CONNECT_IFRAME_URL,
    );
    for (const awsConnectOrigin of awsConnectOrigins) {
      ok(
        hasExactToken(csp, 'frame-ancestors', awsConnectOrigin),
        `Expected frame-ancestors to include exact token: ${awsConnectOrigin}`,
      );
    }
  } else {
    doesNotMatch(csp, /frame-ancestors[^;]* https:\/\/[^;]*\.connect\.aws/);
  }
});

test('Configuration to control pop-ups for SSO when the Portal is in an iframe on Twilio Flex', () => {
  const openerPolicy = swaConfig.globalHeaders['Cross-Origin-Opener-Policy'];

  if (
    shouldBeEnabled(process.env.USE_SSO_AZURE_ENTRA) &&
    (shouldBeEnabled(process.env.USE_IN_TWILIO_FLEX_IFRAME) ||
      process.env.AWS_CONNECT_IFRAME_URL)
  ) {
    match(openerPolicy, /unsafe-none/);
  } else {
    match(openerPolicy, /same-origin/);
  }
});

// The static pages for SSO (see: src/auth/README.md) are opened in pop-ups and hidden iframes, and must never be cached.
test('Configuration to serve the static pages for SSO for each locale', () => {
  const routes = swaConfig.routes.map((route) => route.route);
  const staticFilesRouteIndex = routes.findIndex((route) =>
    route.startsWith('*.{js'),
  );
  const locales = swaConfig.routes
    .filter((route) => route.rewrite?.endsWith('/index.html'))
    .map((route) => route.rewrite.split('/')[1]);

  ok(staticFilesRouteIndex >= 0, 'Contains a route for static files');
  ok(locales.length > 0, 'Contains a route for at least one locale');

  for (const locale of locales) {
    const authRouteIndex = routes.indexOf(`/${locale}/auth/*`);

    ok(authRouteIndex >= 0, `Contains a route for: /${locale}/auth/*`);
    ok(
      authRouteIndex < staticFilesRouteIndex,
      `Route /${locale}/auth/* comes before the route for static files, which sets long-term caching`,
    );
    ok(
      authRouteIndex < routes.indexOf(`/${locale}/*`),
      `Route /${locale}/auth/* comes before the route /${locale}/*, which rewrites to the Portal`,
    );

    const headers = swaConfig.routes[authRouteIndex].headers;

    equal(headers['Cache-Control'], 'no-store');
    equal(headers['Cross-Origin-Opener-Policy'], 'unsafe-none');
  }
});

test('Content-Security-Policy configuration to load PowerBI dashboard(s) in iframe', () => {
  const frameSrcCondition = /frame-src[^;]* https:\/\/app\.powerbi\.com/;

  if (shouldBeEnabled(process.env.USE_POWERBI_DASHBOARDS)) {
    match(csp, frameSrcCondition);
  } else {
    doesNotMatch(csp, frameSrcCondition);
  }
});

test(
  'Content-Security-Policy configuration whether to allow tracking with Matomo',
  { skip: !process.env.MATOMO_CONNECTION_STRING },
  () => {
    const matomoConnectionInfo = parseMatomoConnectionString(
      process.env.MATOMO_CONNECTION_STRING,
    );

    const matomoApiOrigin = new URL(matomoConnectionInfo.api).origin;
    ok(
      hasExactToken(csp, 'connect-src', matomoApiOrigin),
      `Expected connect-src to include exact token: ${matomoApiOrigin}`,
    );

    const matomoSdkOrigin = new URL(matomoConnectionInfo.sdk).origin;
    ok(
      hasExactToken(csp, 'script-src', matomoSdkOrigin),
      `Expected script-src to include exact token: ${matomoSdkOrigin}`,
    );
  },
);
