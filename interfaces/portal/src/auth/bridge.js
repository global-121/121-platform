/**
 * See the README.md-file in this folder for more information.
 */
const bridgeWaitingMessage = window.document.getElementById('waiting');
const bridgeFailedMessage = window.document.getElementById('failed');

const showFailure = (/** @type {unknown} */ error) => {
  console.error('Redirect bridge failed:', error);

  if (bridgeWaitingMessage && bridgeFailedMessage) {
    bridgeWaitingMessage.hidden = true;
    bridgeFailedMessage.hidden = false;
  }
};

try {
  // `msalRedirectBridge` is defined by `msal-redirect-bridge.min.js`, which is loaded before this file.
  window.msalRedirectBridge.broadcastResponseToMainFrame().catch(showFailure);
} catch (error) {
  showFailure(error);
}
