# Single sign-on bridge and relay pages

This folder contains two static pages that the Microsoft Authentication Library (MSAL) needs for single sign-on with Azure Entra. They are plain files, not part of the Angular application, so they load quickly inside pop-ups and hidden iframes.

- `bridge.html` is the redirect URI. Microsoft sends the user (or a pop-up, or a hidden iframe) back to this page after signing in or out. The page passes the response on to the Portal and then navigates away or closes itself.
- `relay.html` is only used when the Portal runs inside an iframe on another website (Twilio Flex, AWS Connect). The Portal opens it as a pop-up; after the user clicks "Continue to sign in" it opens the Microsoft window and passes the response back to the Portal.

The scripts `msal-redirect-bridge.min.js` and `msal-popup-relay.min.js` are copied from `@azure/msal-browser` at build time.

The pages are available at `/auth/` in development and at `/<locale>/auth/` in a localized build.

The URL of `bridge.html` has to be registered as a redirect URI ("Single-page application") in every Azure Entra app registration that is used for single sign-on:

- Deployed: `https://<portal host>/<default locale>/auth/bridge.html`
- Development: `http://localhost:<port>/auth/bridge.html`

> [!WARNING]
> The following depend on the names and location of these files; make sure to update all of them when moving or renaming anything:
>
> - The `assets` in [`angular.json`](../../angular.json)
> - The constants in [`msal-auth.const.ts`](../app/services/auth/strategies/msal-auth/msal-auth.const.ts)
> - The `/<locale>/auth/*` routes in [`staticwebapp.config.base.json`](../../staticwebapp.config.base.json)
> - The checks in [`verify-build.mjs`](../../scripts/verify-build.mjs) and [`verify-deployment-configuration.mjs`](../../scripts/verify-deployment-configuration.mjs)
