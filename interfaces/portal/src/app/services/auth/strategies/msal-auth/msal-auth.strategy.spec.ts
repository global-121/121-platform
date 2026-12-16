import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';

import { MsalBroadcastService, MsalService } from '@azure/msal-angular';
import {
  AccountInfo,
  AuthenticationResult,
  InteractionStatus,
} from '@azure/msal-browser';
import { QueryClient } from '@tanstack/angular-query-experimental';
import { Subject, Subscription } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AppRoutes } from '~/app-routes.const';
import { UserApiService } from '~/domains/user/user.api.service';
import { User } from '~/domains/user/user.model';
import { AUTH_ERROR_IN_STATE_KEY } from '~/services/auth/auth.constants';
import {
  MSAL_HANDLE_REDIRECT_OPTIONS,
  MSAL_REDIRECT_BRIDGE_PATH,
} from '~/services/auth/strategies/msal-auth/msal-auth.const';
import { MsalAuthStrategy } from '~/services/auth/strategies/msal-auth/msal-auth.strategy';
import {
  getUserFromLocalStorage,
  LOCAL_STORAGE_AUTH_USER_KEY,
  LocalStorageUser,
  setUserInLocalStorage,
} from '~/utils/local-storage';
import { getOriginUrl } from '~/utils/url-helper';
import { environment } from '~environment';

const USERNAME = 'test@example.com';
const NEXT_PAGE_URL = '/programs';
const API_SCOPES = [`api://${environment.azure_ad_client_id}/User.read`];
const LOGIN_URL = `${getOriginUrl()}/${AppRoutes.login}`;
const AUTH_CALLBACK_URL = `${getOriginUrl()}/${AppRoutes.authCallback}`;
const REDIRECT_BRIDGE_URL = `${getOriginUrl()}/${MSAL_REDIRECT_BRIDGE_PATH}`;

const currentUser = { username: USERNAME, isEntraUser: true } as User;
const localStorageUser = { username: USERNAME } as LocalStorageUser;
const account = { username: USERNAME, tenantId: 'tenant-id' } as AccountInfo;
const authenticationResult = { account } as AuthenticationResult;

// `window.top` cannot be replaced, so being iframed is simulated by making `window.self` differ from it.
const setIsIframed = ({ isIframed }: { isIframed: boolean }) => {
  vi.stubGlobal('self', isIframed ? {} : window.top);
};

const createMsalServiceMock = () => ({
  handleRedirectObservable: vi.fn(),
  loginRedirect: vi.fn(),
  loginPopup: vi.fn(),
  logoutRedirect: vi.fn(),
  logoutPopup: vi.fn(),
  instance: {
    getAccount: vi.fn(),
    getAllAccounts: vi.fn(),
  },
});

describe('MsalAuthStrategy', () => {
  let strategy: MsalAuthStrategy;
  let msalService: ReturnType<typeof createMsalServiceMock>;
  let interactionStatus$: Subject<InteractionStatus>;
  let subscriptions: Subscription[];
  let router: { navigate: ReturnType<typeof vi.fn>; url: string };
  let queryClient: { query: ReturnType<typeof vi.fn> };

  beforeEach(() => {
    localStorage.clear();
    subscriptions = [];

    msalService = createMsalServiceMock();
    interactionStatus$ = new Subject();
    router = { navigate: vi.fn(), url: NEXT_PAGE_URL };
    queryClient = { query: vi.fn() };

    TestBed.configureTestingModule({
      providers: [
        MsalAuthStrategy,
        { provide: MsalService, useValue: msalService },
        {
          provide: MsalBroadcastService,
          useValue: {
            msalSubject$: new Subject(),
            inProgress$: interactionStatus$,
          },
        },
        { provide: Router, useValue: router },
        {
          provide: UserApiService,
          useValue: { getCurrent: vi.fn(() => () => ({})) },
        },
        { provide: QueryClient, useValue: queryClient },
      ],
    });

    strategy = TestBed.inject(MsalAuthStrategy);
  });

  const startSubscriptions = () => {
    msalService.handleRedirectObservable.mockReturnValue(new Subject());
    subscriptions = strategy.initializeSubscriptions();
  };

  afterEach(() => {
    for (const subscription of subscriptions) {
      subscription.unsubscribe();
    }
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  describe('Logging in', () => {
    it('should start a redirect login that returns to the authentication callback page when not iframed', () => {
      // Arrange
      setIsIframed({ isIframed: false });
      // The redirect login rejects after a timeout, which must not fire after this test
      vi.useFakeTimers();

      // Act
      void strategy.login({ username: USERNAME });

      // Assert
      expect(msalService.loginRedirect).toHaveBeenCalledWith(
        expect.objectContaining({
          scopes: API_SCOPES,
          loginHint: USERNAME,
          redirectStartPage: AUTH_CALLBACK_URL,
        }),
      );
      expect(msalService.loginPopup).not.toHaveBeenCalled();
    });

    it('should start a popup login with the API scope and the username as login hint when iframed', () => {
      // Arrange
      setIsIframed({ isIframed: true });
      msalService.loginPopup.mockReturnValue(new Subject());

      // Act
      void strategy.login({ username: USERNAME });

      // Assert
      expect(msalService.loginPopup).toHaveBeenCalledWith(
        expect.objectContaining({ scopes: API_SCOPES, loginHint: USERNAME }),
      );
      expect(msalService.loginRedirect).not.toHaveBeenCalled();
    });

    it('should resolve without a user when the popup login returns a result', async () => {
      // Arrange
      setIsIframed({ isIframed: true });
      const popupResult$ = new Subject<AuthenticationResult | null>();
      msalService.loginPopup.mockReturnValue(popupResult$);

      // Act
      const loginPromise = strategy.login({ username: USERNAME });
      popupResult$.next(authenticationResult);

      // Assert
      await expect(loginPromise).resolves.toBeNull();
    });

    it('should reject when the popup login returns no result', async () => {
      // Arrange
      setIsIframed({ isIframed: true });
      const popupResult$ = new Subject<AuthenticationResult | null>();
      msalService.loginPopup.mockReturnValue(popupResult$);

      // Act
      const loginPromise = strategy.login({ username: USERNAME });
      popupResult$.next(null);

      // Assert
      await expect(loginPromise).rejects.toThrow(
        'MSAL Strategy: an error occurred while logging in with popup',
      );
    });
  });

  describe('Logging out', () => {
    it('should do nothing when the user has no username', async () => {
      // Act
      await strategy.logout(null);

      // Assert
      expect(msalService.logoutRedirect).not.toHaveBeenCalled();
      expect(msalService.logoutPopup).not.toHaveBeenCalled();
      expect(router.navigate).not.toHaveBeenCalled();
    });

    it('should navigate to the login page without logging out of MSAL when MSAL has no account for the user', async () => {
      // Arrange
      msalService.instance.getAccount.mockReturnValue(null);

      // Act
      await strategy.logout(localStorageUser);

      // Assert
      expect(router.navigate).toHaveBeenCalledWith(['/', AppRoutes.login]);
      expect(msalService.logoutRedirect).not.toHaveBeenCalled();
      expect(msalService.logoutPopup).not.toHaveBeenCalled();
    });

    it('should log out with a redirect to the login page when not iframed', async () => {
      // Arrange
      setIsIframed({ isIframed: false });
      msalService.instance.getAccount.mockReturnValue(account);

      // Act
      await strategy.logout(localStorageUser);

      // Assert
      expect(msalService.logoutRedirect).toHaveBeenCalledWith(
        expect.objectContaining({
          account,
          authority: `${environment.azure_ad_url}/${account.tenantId}`,
          postLogoutRedirectUri: LOGIN_URL,
        }),
      );
      expect(msalService.logoutPopup).not.toHaveBeenCalled();
    });

    it('should log out with a popup that ends on the redirect bridge and send the main window to the login page when iframed', async () => {
      // Arrange
      setIsIframed({ isIframed: true });
      msalService.instance.getAccount.mockReturnValue(account);

      // Act
      await strategy.logout(localStorageUser);

      // Assert
      expect(msalService.logoutPopup).toHaveBeenCalledWith(
        expect.objectContaining({
          account,
          authority: `${environment.azure_ad_url}/${account.tenantId}`,
          mainWindowRedirectUri: LOGIN_URL,
          postLogoutRedirectUri: REDIRECT_BRIDGE_URL,
        }),
      );
      expect(msalService.logoutRedirect).not.toHaveBeenCalled();
    });
  });

  describe('Handling the authentication callback', () => {
    it('should store the current user and navigate to the next page when iframed', async () => {
      // Arrange
      setIsIframed({ isIframed: true });
      queryClient.query.mockResolvedValue({ user: currentUser });

      // Act
      strategy.handleAuthCallback(NEXT_PAGE_URL);

      // Assert
      await vi.waitFor(() => {
        expect(router.navigate).toHaveBeenCalledWith([NEXT_PAGE_URL], {
          state: undefined,
        });
      });
      expect(getUserFromLocalStorage()).toMatchObject({
        username: USERNAME,
        isEntraUser: true,
      });
    });

    it('should not fetch the user or navigate when the redirect has no result', () => {
      // Arrange
      setIsIframed({ isIframed: false });
      const redirectResult$ = new Subject<AuthenticationResult | null>();
      msalService.handleRedirectObservable.mockReturnValue(redirectResult$);

      // Act
      strategy.handleAuthCallback(NEXT_PAGE_URL);
      redirectResult$.next(null);

      // Assert
      expect(queryClient.query).not.toHaveBeenCalled();
      expect(router.navigate).not.toHaveBeenCalled();
    });

    it('should store the current user and navigate to the next page when the redirect has a result', async () => {
      // Arrange
      setIsIframed({ isIframed: false });
      const redirectResult$ = new Subject<AuthenticationResult | null>();
      msalService.handleRedirectObservable.mockReturnValue(redirectResult$);
      queryClient.query.mockResolvedValue({ user: currentUser });

      // Act
      strategy.handleAuthCallback(NEXT_PAGE_URL);
      redirectResult$.next(authenticationResult);

      // Assert
      expect(msalService.handleRedirectObservable).toHaveBeenCalledWith(
        MSAL_HANDLE_REDIRECT_OPTIONS,
      );
      await vi.waitFor(() => {
        expect(router.navigate).toHaveBeenCalledWith([NEXT_PAGE_URL], {
          state: undefined,
        });
      });
      expect(getUserFromLocalStorage()).toMatchObject({
        username: USERNAME,
        isEntraUser: true,
      });
    });

    it('should navigate to the login page with an authentication error when fetching the user fails', async () => {
      // Arrange
      setIsIframed({ isIframed: true });
      queryClient.query.mockRejectedValue(new Error('Unauthorized'));

      // Act
      strategy.handleAuthCallback(NEXT_PAGE_URL);

      // Assert
      await vi.waitFor(() => {
        expect(router.navigate).toHaveBeenCalledWith(['/', AppRoutes.login], {
          state: {
            [AUTH_ERROR_IN_STATE_KEY]:
              'Unknown user account or authentication failed',
          },
        });
      });
      expect(getUserFromLocalStorage()).toBeNull();
    });
  });

  describe('Logging out in another tab', () => {
    const dispatchStorageEvent = ({
      key,
      newValue,
    }: {
      key: null | string;
      newValue: null | string;
    }) => {
      window.dispatchEvent(new StorageEvent('storage', { key, newValue }));
    };

    it('should navigate to the login page with the current page as return URL when the stored user is removed', () => {
      // Arrange
      startSubscriptions();

      // Act
      dispatchStorageEvent({
        key: LOCAL_STORAGE_AUTH_USER_KEY,
        newValue: null,
      });

      // Assert
      expect(router.navigate).toHaveBeenCalledWith(['/', AppRoutes.login], {
        queryParams: { returnUrl: NEXT_PAGE_URL },
      });
    });

    it('should navigate to the login page when all storage is cleared', () => {
      // Arrange
      startSubscriptions();

      // Act
      dispatchStorageEvent({ key: null, newValue: null });

      // Assert
      expect(router.navigate).toHaveBeenCalledWith(['/', AppRoutes.login], {
        queryParams: { returnUrl: NEXT_PAGE_URL },
      });
    });

    it('should not navigate when a user is stored', () => {
      // Arrange
      startSubscriptions();

      // Act
      dispatchStorageEvent({
        key: LOCAL_STORAGE_AUTH_USER_KEY,
        newValue: JSON.stringify(localStorageUser),
      });

      // Assert
      expect(router.navigate).not.toHaveBeenCalled();
    });

    it('should not navigate when something else is removed from storage', () => {
      // Arrange
      startSubscriptions();

      // Act
      dispatchStorageEvent({ key: 'something-else', newValue: null });

      // Assert
      expect(router.navigate).not.toHaveBeenCalled();
    });

    it('should not navigate when the login page is already shown', () => {
      // Arrange
      router.url = `/${AppRoutes.login}?returnUrl=%2Fprograms`;
      startSubscriptions();

      // Act
      dispatchStorageEvent({
        key: LOCAL_STORAGE_AUTH_USER_KEY,
        newValue: null,
      });

      // Assert
      expect(router.navigate).not.toHaveBeenCalled();
    });
  });

  describe('Session expiration and password', () => {
    it('should never consider the user expired', () => {
      // Act
      const isUserExpired = strategy.isUserExpired();

      // Assert
      expect(isUserExpired).toBe(false);
    });

    it('should not report an expiration while MSAL is still handling an interaction', () => {
      // Arrange
      setUserInLocalStorage(currentUser);
      msalService.instance.getAllAccounts.mockReturnValue([]);
      startSubscriptions();
      interactionStatus$.next(InteractionStatus.HandleRedirect);

      // Act
      const timeUntilExpiration = strategy.getTimeUntilExpiration();

      // Assert
      expect(timeUntilExpiration).toBe(Infinity);
    });

    it('should not report an expiration when no user is stored', () => {
      // Arrange
      msalService.instance.getAllAccounts.mockReturnValue([]);
      startSubscriptions();
      interactionStatus$.next(InteractionStatus.None);

      // Act
      const timeUntilExpiration = strategy.getTimeUntilExpiration();

      // Assert
      expect(timeUntilExpiration).toBe(Infinity);
    });

    it('should not report an expiration when MSAL has an account for the stored user', () => {
      // Arrange
      setUserInLocalStorage(currentUser);
      msalService.instance.getAllAccounts.mockReturnValue([account]);
      startSubscriptions();
      interactionStatus$.next(InteractionStatus.None);

      // Act
      const timeUntilExpiration = strategy.getTimeUntilExpiration();

      // Assert
      expect(timeUntilExpiration).toBe(Infinity);
    });

    it('should report the session as expired when a user is stored but MSAL has no account', () => {
      // Arrange
      setUserInLocalStorage(currentUser);
      msalService.instance.getAllAccounts.mockReturnValue([]);
      startSubscriptions();
      interactionStatus$.next(InteractionStatus.None);

      // Act
      const timeUntilExpiration = strategy.getTimeUntilExpiration();

      // Assert
      expect(timeUntilExpiration).toBe(0);
    });

    it('should reject changing the password', async () => {
      // Act
      const changePasswordPromise = strategy.changePassword();

      // Assert
      await expect(changePasswordPromise).rejects.toThrow(
        'This should never be called for MSAL service.',
      );
    });
  });
});
