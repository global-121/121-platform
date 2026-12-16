/**
 * See the README.md-file in this folder for more information.
 */
// `msalRedirectBridge` is defined by `msal-redirect-bridge.min.js`, which is loaded before this file.
window.msalRedirectBridge.broadcastResponseToMainFrame().catch((error) => {
  console.error('Redirect bridge failed:', error);
});
