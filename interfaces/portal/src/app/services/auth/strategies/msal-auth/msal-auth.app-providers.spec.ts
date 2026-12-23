import {
  HttpClient,
  provideHttpClient,
  withInterceptorsFromDi,
} from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';

import {
  MSAL_INSTANCE,
  MsalBroadcastService,
  MsalService,
} from '@azure/msal-angular';
import { AccountInfo, InteractionStatus } from '@azure/msal-browser';
import { of } from 'rxjs';
import { withoutTrailingSlash } from 'ufo';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getMsalAuthAppProviders } from '~/services/auth/strategies/msal-auth/msal-auth.app-providers';
import {
  MSAL_POPUP_RELAY_PATH,
  MSAL_POPUP_RELAY_PROTOCOL_VERSION,
  MSAL_REDIRECT_BRIDGE_PATH,
} from '~/services/auth/strategies/msal-auth/msal-auth.const';
import { getOriginUrl } from '~/utils/url-helper';
import { environment } from '~environment';

const API_URL = withoutTrailingSlash(environment.url_121_service_api);
const API_SCOPES = [`api://${environment.azure_ad_client_id}/User.read`];
const ACCESS_TOKEN = 'test-token';
const AUTHORIZATION_HEADER = 'Authorization';

const account = { username: 'test@example.com' } as AccountInfo;

const createMsalServiceStub = () => ({
  acquireTokenSilent: vi.fn(() =>
    of({ accessToken: ACCESS_TOKEN, scopes: API_SCOPES }),
  ),
  getLogger: () => ({
    verbose: vi.fn(),
    info: vi.fn(),
    infoPii: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
  }),
  instance: {
    getActiveAccount: () => account,
    getAllAccounts: () => [account],
  },
});

describe('MSAL interceptor with the portal configuration', () => {
  let httpClient: HttpClient;
  let httpTestingController: HttpTestingController;
  let msalService: ReturnType<typeof createMsalServiceStub>;

  beforeEach(() => {
    msalService = createMsalServiceStub();

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptorsFromDi()),
        provideHttpClientTesting(),
        ...getMsalAuthAppProviders(),
        { provide: MsalService, useValue: msalService },
        {
          provide: MsalBroadcastService,
          useValue: { inProgress$: of(InteractionStatus.None) },
        },
      ],
    });

    httpClient = TestBed.inject(HttpClient);
    httpTestingController = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTestingController.verify();
    vi.restoreAllMocks();
  });

  it('should add an access token for the API scope to a request to the 121-service', () => {
    // Arrange
    const url = `${API_URL}/programs`;

    // Act
    httpClient.get(url).subscribe();

    // Assert
    const { request } = httpTestingController.expectOne(url);
    expect(request.headers.get(AUTHORIZATION_HEADER)).toBe(
      `Bearer ${ACCESS_TOKEN}`,
    );
    expect(msalService.acquireTokenSilent).toHaveBeenCalledWith(
      expect.objectContaining({ scopes: API_SCOPES }),
    );
  });

  it('should add an access token to a request to the 121-service with a nested path and a query string', () => {
    // Arrange
    const url = `${API_URL}/programs/1/registrations?page=1&limit=10`;

    // Act
    httpClient.get(url).subscribe();

    // Assert
    const { request } = httpTestingController.expectOne(url);
    expect(request.headers.get(AUTHORIZATION_HEADER)).toBe(
      `Bearer ${ACCESS_TOKEN}`,
    );
  });

  it('should add an access token to a request to the 121-service that changes data', () => {
    // Arrange
    const url = `${API_URL}/programs/1/payments`;

    // Act
    httpClient.post(url, {}).subscribe();

    // Assert
    const { request } = httpTestingController.expectOne(url);
    expect(request.headers.get(AUTHORIZATION_HEADER)).toBe(
      `Bearer ${ACCESS_TOKEN}`,
    );
  });

  it('should add an access token to a request to the 121-service when the configured API URL ends with a slash', () => {
    // Arrange
    vi.spyOn(environment, 'url_121_service_api', 'get').mockReturnValue(
      `${API_URL}/`,
    );
    const url = `${API_URL}/programs`;

    // Act
    httpClient.get(url).subscribe();

    // Assert
    const { request } = httpTestingController.expectOne(url);
    expect(request.headers.get(AUTHORIZATION_HEADER)).toBe(
      `Bearer ${ACCESS_TOKEN}`,
    );
  });

  it('should not add an access token to the login request of the 121-service', () => {
    // Arrange
    const url = `${API_URL}/users/login`;

    // Act
    httpClient.post(url, {}).subscribe();

    // Assert
    const { request } = httpTestingController.expectOne(url);
    expect(request.headers.has(AUTHORIZATION_HEADER)).toBe(false);
    expect(msalService.acquireTokenSilent).not.toHaveBeenCalled();
  });

  it('should not add an access token to a request to another host', () => {
    // Arrange
    const url = 'https://example.org/anything';

    // Act
    httpClient.get(url).subscribe();

    // Assert
    const { request } = httpTestingController.expectOne(url);
    expect(request.headers.has(AUTHORIZATION_HEADER)).toBe(false);
    expect(msalService.acquireTokenSilent).not.toHaveBeenCalled();
  });
});

describe('MSAL instance with the portal configuration', () => {
  const getAuthConfiguration = () => {
    TestBed.configureTestingModule({
      providers: [...getMsalAuthAppProviders()],
    });

    return TestBed.inject(MSAL_INSTANCE).getConfiguration().auth;
  };

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('should send Microsoft back to the redirect bridge page', () => {
    // Act
    const authConfiguration = getAuthConfiguration();

    // Assert
    expect(authConfiguration.redirectUri).toBe(
      `${getOriginUrl()}/${MSAL_REDIRECT_BRIDGE_PATH}`,
    );
  });

  it('should not use the popup relay page when not iframed', () => {
    // Act
    const authConfiguration = getAuthConfiguration();

    // Assert
    expect(authConfiguration.popupRelayUri).toBe('');
  });

  it('should use the popup relay page with the authenticated protocol when iframed', () => {
    // Arrange
    // `window.top` cannot be replaced, so being iframed is simulated by making `window.self` differ from it.
    vi.stubGlobal('self', {});

    // Act
    const authConfiguration = getAuthConfiguration();

    // Assert
    expect(authConfiguration).toMatchObject({
      popupRelayUri: `${getOriginUrl()}/${MSAL_POPUP_RELAY_PATH}`,
      popupRelayProtocolVersion: MSAL_POPUP_RELAY_PROTOCOL_VERSION,
    });
  });
});
