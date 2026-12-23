import { BrowserContext, Request } from '@playwright/test';

import { UserData } from '@121-service/src/user/user.interface';

// Fakes the 121-service for tests that log in with a faked identity provider:
// the real 121-service rejects the access token of a fake identity provider.

const API_URL_PATTERN = '**/api/**';
export const CURRENT_USER_PATH = '/api/users/current';
const UNAUTHORIZED_STATUS_CODE = 401;

interface RecordedRequest {
  readonly method: string;
  readonly path: string;
  readonly authorization: string | undefined;
}

const getCorsHeaders = ({
  request,
}: {
  request: Request;
}): Record<string, string> => ({
  'access-control-allow-origin': request.headers().origin ?? '*',
  'access-control-allow-credentials': 'true',
  'access-control-allow-headers': '*',
  'access-control-allow-methods': '*',
});

/**
 * @param currentUser the user that the 121-service knows for the access token, or `null` when it knows none
 * @returns the requests that the Portal made to the 121-service
 */
export const fake121Service = async ({
  context,
  currentUser,
}: {
  context: BrowserContext;
  currentUser: null | UserData;
}): Promise<RecordedRequest[]> => {
  const recordedRequests: RecordedRequest[] = [];

  await context.route(API_URL_PATTERN, async (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const headers = getCorsHeaders({ request });

    recordedRequests.push({
      method: request.method(),
      path,
      authorization: request.headers().authorization,
    });

    if (path !== CURRENT_USER_PATH) {
      await route.fulfill({ headers, json: [] });
      return;
    }

    if (!currentUser) {
      await route.fulfill({
        status: UNAUTHORIZED_STATUS_CODE,
        headers,
        json: { message: 'Unauthorized' },
      });
      return;
    }

    await route.fulfill({ headers, json: { user: currentUser } });
  });

  return recordedRequests;
};

export const singleSignOnUser = {
  id: 1,
  username: 'single-sign-on-user@example.org',
  permissions: {},
  isAdmin: true,
  isEntraUser: true,
  isOrganizationAdmin: true,
} as const satisfies UserData;
