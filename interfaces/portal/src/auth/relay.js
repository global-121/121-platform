/**
 * See the README.md-file in this folder for more information.
 */
const relayStartMessage = window.document.getElementById('start');
const relayWaitingMessage = window.document.getElementById('waiting');
const relayFailedMessage = window.document.getElementById('failed');
const continueButton = window.document.getElementById('continue');

if (
  relayStartMessage &&
  relayWaitingMessage &&
  relayFailedMessage &&
  continueButton
) {
  // The relay opens the Microsoft window, which browsers only allow as a direct result of a click.
  continueButton.addEventListener('click', () => {
    relayStartMessage.hidden = true;

    try {
      // `msalPopupRelay` is defined by `msal-popup-relay.min.js`, which is loaded before this file.
      window.msalPopupRelay.runPopupRelay({
        protocolVersion: 2,
        allowedAuthorityOrigins: ['https://login.microsoftonline.com'],
      });
      relayWaitingMessage.hidden = false;
    } catch (error) {
      console.error('Popup relay failed:', error);
      relayFailedMessage.hidden = false;
    }
  });
}
