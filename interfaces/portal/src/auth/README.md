# Single sign-on bridge and relay pages

This folder contains two static pages that the Microsoft Authentication Library (MSAL) needs for single sign-on with Azure Entra. They are plain files, not part of the Angular application, so they load quickly inside pop-ups and hidden iframes.

- `bridge.html` is the redirect URI. Microsoft sends the user (or a pop-up, or a hidden iframe) back to this page after signing in. The page passes the response on to the Portal and then navigates away or closes itself.
- `relay.html` is only used when the Portal runs inside an iframe on another website (Twilio Flex, AWS Connect). The Portal opens it as a pop-up; after the user clicks "Continue" it opens the Microsoft window and passes the response back to the Portal. It is not used when signing out: an embedded Portal only removes its own tokens, and the user stays signed in at Microsoft.

The scripts `msal-redirect-bridge.min.js` and `msal-popup-relay.min.js` are copied from `@azure/msal-browser` at build time.

The pages are available at `/auth/` in development and at `/<locale>/auth/` in a localized build.

Two URLs have to be registered as redirect URIs ("Single-page application") in every Azure Entra app registration that is used for single sign-on:

| URL                     | Used for                                                                                            | Deployed                                                  | Development                                |
| ----------------------- | --------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | ------------------------------------------ |
| `bridge.html`           | Signing in                                                                                          | `https://<portal host>/<default locale>/auth/bridge.html` | `http://localhost:<port>/auth/bridge.html` |
| The Portal's login page | Signing out. Without it, users stay on Microsoft's sign-out page instead of returning to the Portal | `https://<portal host>/<default locale>/login`            | `http://localhost:<port>/login`            |

> [!WARNING]
> The following depend on the names and location of these files; make sure to update all of them when moving or renaming anything:
>
> - The `assets` in [`angular.json`](../../angular.json)
> - The constants in [`msal-auth.const.ts`](../app/services/auth/strategies/msal-auth/msal-auth.const.ts)
> - The `/<locale>/auth/*` routes in [`staticwebapp.config.base.json`](../../staticwebapp.config.base.json)
> - The checks in [`verify-build.mjs`](../../scripts/verify-build.mjs) and [`verify-deployment-configuration.mjs`](../../scripts/verify-deployment-configuration.mjs)
