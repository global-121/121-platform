// The MSAL scripts that `bridge.html` and `relay.html` load each define one global.
interface Window {
  msalPopupRelay: typeof import('@azure/msal-browser/popup-relay');
  msalRedirectBridge: typeof import('@azure/msal-browser/redirect-bridge');
}
