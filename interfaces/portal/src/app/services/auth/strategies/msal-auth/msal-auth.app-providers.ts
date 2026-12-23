import { HTTP_INTERCEPTORS } from '@angular/common/http';

import {
  MSAL_GUARD_CONFIG,
  MSAL_INSTANCE,
  MSAL_INTERCEPTOR_CONFIG,
  MsalBroadcastService,
  MsalGuard,
  MsalGuardConfiguration,
  MsalInterceptor,
  MsalInterceptorConfiguration,
  MsalService,
} from '@azure/msal-angular';
import {
  BrowserCacheLocation,
  InteractionType,
  IPublicClientApplication,
  LogLevel,
  PublicClientApplication,
} from '@azure/msal-browser';
import { withoutTrailingSlash } from 'ufo';

import { AppRoutes } from '~/app-routes.const';
import {
  MSAL_API_SCOPE_NAME,
  MSAL_POPUP_RELAY_PATH,
  MSAL_POPUP_RELAY_PROTOCOL_VERSION,
  MSAL_POPUP_TIMEOUT_IN_MILLISECONDS,
  MSAL_REDIRECT_BRIDGE_PATH,
} from '~/services/auth/strategies/msal-auth/msal-auth.const';
import { isIframed } from '~/utils/is-iframed';
import { getOriginUrl } from '~/utils/url-helper';
import { environment } from '~environment';

const MSALInstanceFactory = (): IPublicClientApplication =>
  new PublicClientApplication({
    auth: {
      clientId: environment.azure_ad_client_id,
      authority: `${environment.azure_ad_url}/${environment.azure_ad_tenant_id}`,
      redirectUri: `${getOriginUrl()}/${MSAL_REDIRECT_BRIDGE_PATH}`,
      postLogoutRedirectUri: `${getOriginUrl()}/${AppRoutes.login}`,
      ...getPopupRelayOptions(),
    },
    cache: {
      cacheLocation: BrowserCacheLocation.LocalStorage,
    },
    system: {
      allowPlatformBroker: false, // Disables WAM Broker
      allowRedirectInIframe: false,
      popupBridgeTimeout: MSAL_POPUP_TIMEOUT_IN_MILLISECONDS,
      loggerOptions: {
        // eslint-disable-next-line max-params -- External package defines this AP
        loggerCallback: (_level, message, containsPii) => {
          console.log(containsPii ? '👤' : '🌐', message);
        },
        piiLoggingEnabled: !environment.production,
        logLevel: LogLevel.Info,
      },
    },
  });

// A popup opened from a cross-site iframe cannot reach the iframe directly, so it goes through a relay page.
const getPopupRelayOptions = () => {
  if (!isIframed()) {
    return {};
  }

  return {
    popupRelayUri: `${getOriginUrl()}/${MSAL_POPUP_RELAY_PATH}`,
    popupRelayProtocolVersion: MSAL_POPUP_RELAY_PROTOCOL_VERSION,
  } as const;
};

const MSALInterceptorConfigFactory = (): MsalInterceptorConfiguration => {
  // A trailing slash would turn the wildcard below into `//*`, which matches no request.
  const apiUrl = withoutTrailingSlash(environment.url_121_service_api);

  const protectedResourceMap = new Map<string, null | string[]>([
    // list open endpoints here first, without scopes
    [`${apiUrl}/users/login`, null],
    // then catch all other protected endpoints with this wildcard
    [
      `${apiUrl}/*`,
      [`api://${environment.azure_ad_client_id}/${MSAL_API_SCOPE_NAME}`],
    ],
  ]);

  return {
    interactionType: isIframed()
      ? InteractionType.Popup
      : InteractionType.Redirect,
    protectedResourceMap,
    strictMatching: true,
  };
};

const MSALGuardConfigFactory = (): MsalGuardConfiguration => ({
  loginFailedRoute: `/${AppRoutes.login}`,
  interactionType: isIframed()
    ? InteractionType.Popup
    : InteractionType.Redirect,
});

export const getMsalAuthAppProviders = () => [
  {
    provide: HTTP_INTERCEPTORS,
    useClass: MsalInterceptor,
    multi: true,
  },
  {
    provide: MSAL_INSTANCE,
    useFactory: MSALInstanceFactory,
  },
  {
    provide: MSAL_GUARD_CONFIG,
    useFactory: MSALGuardConfigFactory,
  },
  {
    provide: MSAL_INTERCEPTOR_CONFIG,
    useFactory: MSALInterceptorConfigFactory,
  },
  MsalService,
  MsalGuard,
  MsalBroadcastService,
];
