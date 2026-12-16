/**
 * See the README.md-file in this folder for more information.
 */
const continueButton = window.document.getElementById('continue');

if (continueButton) {
  // The relay opens the Microsoft window, which browsers only allow as a direct result of a click.
  continueButton.addEventListener('click', () => {
    try {
      // `msalPopupRelay` is defined by `msal-popup-relay.min.js`, which is loaded before this file.
      window.msalPopupRelay.runPopupRelay({
        protocolVersion: 2,
        allowedAuthorityOrigins: ['https://login.microsoftonline.com'],
      });
    } catch (error) {
      console.error('Popup relay failed:', error);
    }
  });
}
