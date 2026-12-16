import { inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';

import { MsalBroadcastService, MsalService } from '@azure/msal-angular';
import {
  AuthenticationResult,
  EndSessionPopupRequest,
  EndSessionRequest,
  EventMessage,
  InteractionStatus,
  PopupRequest,
  RedirectRequest,
} from '@azure/msal-browser';
import { QueryClient } from '@tanstack/angular-query-experimental';
import { filter, fromEvent } from 'rxjs';

import { AppRoutes } from '~/app-routes.const';
import { UserApiService } from '~/domains/user/user.api.service';
import { User } from '~/domains/user/user.model';
import { AUTH_ERROR_IN_STATE_KEY } from '~/services/auth/auth.constants';
import { IAuthStrategy } from '~/services/auth/auth-strategy.interface';
import { getMsalAuthAppProviders } from '~/services/auth/strategies/msal-auth/msal-auth.app-providers';
import {
  MSAL_API_SCOPE_NAME,
  MSAL_HANDLE_REDIRECT_OPTIONS,
  MSAL_REDIRECT_BRIDGE_PATH,
} from '~/services/auth/strategies/msal-auth/msal-auth.const';
import { MsalAuthLoginComponent } from '~/services/auth/strategies/msal-auth/msal-auth.login.component';
import { isIframed } from '~/utils/is-iframed';
import {
  getUserFromLocalStorage,
  LOCAL_STORAGE_AUTH_USER_KEY,
  LocalStorageUser,
  setUserInLocalStorage,
} from '~/utils/local-storage';
import { getOriginUrl } from '~/utils/url-helper';
import { environment } from '~environment';

@Injectable({
  providedIn: 'root',
})
export class MsalAuthStrategy implements IAuthStrategy {
  static readonly APP_PROVIDERS = getMsalAuthAppProviders();

  public LoginComponent = MsalAuthLoginComponent;
  public ChangePasswordComponent = null;

  private readonly msalService = inject(MsalService);
  private readonly msalBroadcastService = inject(MsalBroadcastService);
  private readonly router = inject(Router);
  private readonly userApiService = inject(UserApiService);
  private queryClient = inject(QueryClient);

  // MSAL only knows its accounts reliably once it is initialized and has finished handling a redirect.
  private isInteractionSettled = false;

  public initializeSubscriptions() {
    return [
      this.msalService
        .handleRedirectObservable(MSAL_HANDLE_REDIRECT_OPTIONS)
        .subscribe(), // Subscribing to handleRedirectObservable before any other functions both initializes the application and ensures redirects are handled
      this.msalBroadcastService.inProgress$
        .pipe(filter((status) => status === InteractionStatus.None))
        .subscribe(() => {
          this.isInteractionSettled = true;
        }),
      // The browser only sends storage events to the other tabs of the Portal
      fromEvent<StorageEvent>(window, 'storage')
        .pipe(filter((event) => this.isStoredUserRemoved(event)))
        .subscribe(() => {
          void this.redirectToLoginAfterLogoutInOtherTab();
        }),
      this.msalBroadcastService.msalSubject$.subscribe(
        (result: EventMessage) => {
          console.log('🚀 ~ MsalAuthStrategy ~ .subscribe ~ result:', result);
        },
      ),
    ];
  }

  private isStoredUserRemoved(event: StorageEvent): boolean {
    const isAllStorageCleared = event.key === null;
    const isStoredUserChanged = event.key === LOCAL_STORAGE_AUTH_USER_KEY;

    if (!isAllStorageCleared && !isStoredUserChanged) {
      return false;
    }

    return event.newValue === null;
  }

  private async redirectToLoginAfterLogoutInOtherTab(): Promise<void> {
    const currentUrl = this.router.url;

    if (currentUrl.startsWith(`/${AppRoutes.login}`)) {
      return;
    }

    await this.router.navigate(['/', AppRoutes.login], {
      queryParams: { returnUrl: currentUrl },
    });
  }

  public async login(credentials: { username: string }) {
    const loginRequest: PopupRequest | RedirectRequest = {
      scopes: [
        `api://${environment.azure_ad_client_id}/${MSAL_API_SCOPE_NAME}`,
      ],
      loginHint: credentials.username,
    };

    // Popup scenario
    if (isIframed()) {
      return new Promise<null>((resolve, reject) => {
        const sub = this.msalService
          .loginPopup(loginRequest)
          .subscribe((data: AuthenticationResult | null) => {
            sub.unsubscribe();
            if (!data) {
              reject(
                new Error(
                  'MSAL Strategy: an error occurred while logging in with popup',
                ),
              );
            } else {
              resolve(null);
            }
          });
      });
    }

    // Redirect scenario
    this.msalService.loginRedirect({
      ...loginRequest,
      // The redirect bridge sends the user back to this page, which fetches the user and navigates on
      redirectStartPage: `${getOriginUrl()}/${AppRoutes.authCallback}`,
    });

    // The user is being fetched & set in msal-auth.callback.component
    return new Promise<User>((_resolve, reject) => {
      setTimeout(() => {
        reject(new Error('SSO login timed out'));
      }, 60000);
    });
  }

  public async logout(user: LocalStorageUser | null) {
    if (!user?.username) {
      return;
    }

    const currentUser = this.msalService.instance.getAccount({
      username: user.username,
    });

    if (!currentUser) {
      return this.router.navigate(['/', AppRoutes.login]);
    }

    const loginUrl = `${getOriginUrl()}/${AppRoutes.login}`;
    const authority = `${environment.azure_ad_url}/${currentUser.tenantId}`;

    if (isIframed()) {
      const logoutPopupRequest: EndSessionPopupRequest = {
        account: currentUser,
        authority,
        mainWindowRedirectUri: loginUrl,
        // The popup must end on the redirect bridge, which reports back and closes it
        postLogoutRedirectUri: `${getOriginUrl()}/${MSAL_REDIRECT_BRIDGE_PATH}`,
      };
      this.msalService.logoutPopup(logoutPopupRequest);
      return;
    }

    const logoutRedirectRequest: EndSessionRequest = {
      account: currentUser,
      authority,
      postLogoutRedirectUri: loginUrl,
    };
    this.msalService.logoutRedirect(logoutRedirectRequest);
    return;
  }

  public async changePassword() {
    return Promise.reject(
      new Error('This should never be called for MSAL service.'),
    );
  }

  public isUserExpired() {
    // Not applicable for MSAL
    return false;
  }

  // MSAL refreshes tokens itself, so the session only counts as expired
  // when the portal still has a stored user but MSAL has no account left
  // (browser restarted). Logging out in another tab removes the stored user,
  // which is handled by the storage event in initializeSubscriptions.
  public getTimeUntilExpiration(): number {
    if (!this.isInteractionSettled) {
      return Infinity;
    }

    if (!getUserFromLocalStorage()) {
      return Infinity;
    }

    if (this.msalService.instance.getAllAccounts().length > 0) {
      return Infinity;
    }

    return 0;
  }

  public handleAuthCallback(nextPageUrl: string) {
    if (isIframed()) {
      void this.refreshUserAndNavigate(nextPageUrl);
      return;
    }

    const subscription = this.msalService
      .handleRedirectObservable(MSAL_HANDLE_REDIRECT_OPTIONS)
      .subscribe((data: AuthenticationResult | null) => {
        if (!data) {
          return;
        }
        subscription.unsubscribe();

        void this.refreshUserAndNavigate(nextPageUrl);
      });
  }

  async refreshUserAndNavigate(nextPageUrl: string) {
    try {
      const currentUser = await this.queryClient.query(
        this.userApiService.getCurrent()(),
      );
      setUserInLocalStorage(currentUser.user);
      await this.router.navigate([nextPageUrl], {
        // set to undefined because otherwise the auth error lingers in some local/session storage
        state: undefined,
      });
    } catch {
      await this.router.navigate(['/', AppRoutes.login], {
        state: {
          [AUTH_ERROR_IN_STATE_KEY]: $localize`Unknown user account or authentication failed`,
        },
      });
    }
  }
}
