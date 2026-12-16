import { BrowserContext, Request, Route } from '@playwright/test';

// Fakes the Azure Entra endpoints that the Microsoft Authentication Library (MSAL) uses,
// so that the real library in the Portal can run a full single sign-on round trip without Azure Entra.

const IDENTITY_PROVIDER_ORIGIN = 'https://login.microsoftonline.com';
const FAKE_AUTHORIZATION_CODE = 'fake-authorization-code';
const FAKE_REFRESH_TOKEN = 'fake-refresh-token';
const FAKE_USER_OBJECT_ID = '33333333-3333-4333-8333-333333333333';
const TOKEN_LIFETIME_IN_SECONDS = 3600;
const QUERY_RESPONSE_MODE = 'query';

export const FAKE_ACCESS_TOKEN = 'fake-access-token';

const CORS_HEADERS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
};

const encodeBase64Url = ({ value }: { value: object }): string =>
  Buffer.from(JSON.stringify(value)).toString('base64url');

const getTenantId = ({ request }: { request: Request }): string => {
  const [tenantId] = new URL(request.url()).pathname.split('/').filter(Boolean);

  return tenantId;
};

const createClientInfo = ({ tenantId }: { tenantId: string }): string =>
  encodeBase64Url({ value: { uid: FAKE_USER_OBJECT_ID, utid: tenantId } });

const redirectBrowserTo = async ({
  route,
  url,
}: {
  route: Route;
  url: string;
}): Promise<void> => {
  await route.fulfill({
    contentType: 'text/html',
    body: `<script>window.location.replace(${JSON.stringify(url)});</script>`,
  });
};

// MSAL does not verify the signature of the ID token, but it does compare its nonce with the one it sent.
const createUnsignedIdToken = ({
  clientId,
  tenantId,
  username,
  nonce,
}: {
  clientId: string;
  tenantId: string;
  username: string;
  nonce: string;
}): string => {
  const issuedAt = Math.floor(Date.now() / 1000);
  const header = encodeBase64Url({ value: { alg: 'none', typ: 'JWT' } });
  const claims = encodeBase64Url({
    value: {
      aud: clientId,
      iss: `${IDENTITY_PROVIDER_ORIGIN}/${tenantId}/v2.0`,
      iat: issuedAt,
      nbf: issuedAt,
      exp: issuedAt + TOKEN_LIFETIME_IN_SECONDS,
      nonce,
      oid: FAKE_USER_OBJECT_ID,
      preferred_username: username,
      sub: FAKE_USER_OBJECT_ID,
      tid: tenantId,
      ver: '2.0',
    },
  });

  return `${header}.${claims}.`;
};

/**
 * @returns the nonce of the authorization request, which has to be repeated in the ID token
 */
const answerAuthorizationRequest = async ({
  route,
}: {
  route: Route;
}): Promise<string> => {
  const request = route.request();
  const parameters = new URL(request.url()).searchParams;
  const redirectUri = parameters.get('redirect_uri');

  if (!redirectUri) {
    throw new Error('Authorization request without redirect_uri');
  }

  const response = new URLSearchParams({
    code: FAKE_AUTHORIZATION_CODE,
    state: parameters.get('state') ?? '',
    client_info: createClientInfo({ tenantId: getTenantId({ request }) }),
  });
  const separator =
    parameters.get('response_mode') === QUERY_RESPONSE_MODE ? '?' : '#';

  await redirectBrowserTo({
    route,
    url: `${redirectUri}${separator}${response.toString()}`,
  });

  return parameters.get('nonce') ?? '';
};

const answerTokenRequest = async ({
  route,
  username,
  nonce,
}: {
  route: Route;
  username: string;
  nonce: string;
}): Promise<void> => {
  const request = route.request();
  const parameters = new URLSearchParams(request.postData() ?? '');
  const tenantId = getTenantId({ request });

  await route.fulfill({
    headers: CORS_HEADERS,
    json: {
      token_type: 'Bearer',
      scope: parameters.get('scope') ?? '',
      expires_in: TOKEN_LIFETIME_IN_SECONDS,
      ext_expires_in: TOKEN_LIFETIME_IN_SECONDS,
      access_token: FAKE_ACCESS_TOKEN,
      refresh_token: FAKE_REFRESH_TOKEN,
      id_token: createUnsignedIdToken({
        clientId: parameters.get('client_id') ?? '',
        tenantId,
        username,
        nonce,
      }),
      client_info: createClientInfo({ tenantId }),
    },
  });
};

const answerLogoutRequest = async ({
  route,
}: {
  route: Route;
}): Promise<void> => {
  const parameters = new URL(route.request().url()).searchParams;
  const postLogoutRedirectUri = parameters.get('post_logout_redirect_uri');
  const state = parameters.get('state');

  if (!postLogoutRedirectUri) {
    throw new Error('Logout request without post_logout_redirect_uri');
  }

  if (!state) {
    await redirectBrowserTo({ route, url: postLogoutRedirectUri });
    return;
  }

  const response = new URLSearchParams({ state });

  await redirectBrowserTo({
    route,
    url: `${postLogoutRedirectUri}?${response.toString()}`,
  });
};

export const fakeIdentityProvider = async ({
  context,
  username,
}: {
  context: BrowserContext;
  username: string;
}): Promise<void> => {
  let nonce = '';

  await context.route(`${IDENTITY_PROVIDER_ORIGIN}/**`, async (route) => {
    const { pathname } = new URL(route.request().url());

    if (pathname.endsWith('/oauth2/v2.0/authorize')) {
      nonce = await answerAuthorizationRequest({ route });
      return;
    }

    if (pathname.endsWith('/oauth2/v2.0/token')) {
      await answerTokenRequest({ route, username, nonce });
      return;
    }

    if (pathname.endsWith('/oauth2/v2.0/logout')) {
      await answerLogoutRequest({ route });
      return;
    }

    throw new Error(
      `The fake identity provider has no answer for: ${route.request().method()} ${pathname}`,
    );
  });
};
