// The static pages in `src/auth/` are served from these paths; see `src/auth/README.md`.
export const MSAL_REDIRECT_BRIDGE_PATH = 'auth/bridge.html';
export const MSAL_POPUP_RELAY_PATH = 'auth/relay.html';
export const MSAL_POPUP_RELAY_PROTOCOL_VERSION = 2;
export const MSAL_API_SCOPE_NAME = 'User.read';
// How long the Portal waits for a pop-up to finish. The same as the limit of the relay page (`runPopupRelay`),
// so a user who continues late does not end up in a pop-up that nothing listens to anymore.
export const MSAL_POPUP_TIMEOUT_IN_MILLISECONDS = 300_000;
// MSAL memoises the result of the first redirect-handling call, so every call must pass the same options.
export const MSAL_HANDLE_REDIRECT_OPTIONS = {
  navigateToLoginRequestUrl: false,
} as const;
