import { interval, Subscription } from 'rxjs';

/**
 * Starts a continuous monitor that checks for token expiration at regular intervals.
 *
 * Design decisions:
 * - **Always runs**: Monitor starts immediately when called, regardless of login state.
 *   This handles scenarios where users reopen the browser after hours/days and still have a valid token.
 * - **Continues running**: Monitor keeps running even after expiry is triggered. It naturally
 *   returns early when `getTimeUntilExpiration` returns `Infinity`, avoiding duplicate callbacks.
 * - **Strategy-agnostic**: Delegates expiration logic to the caller via `getTimeUntilExpiration`.
 *   - BasicAuth: Returns actual time until token expires (reads from localStorage).
 *   - MSAL: Returns `Infinity` because MSAL handles token refresh automatically, except when
 *     the portal still has a stored user while MSAL has no account left; then it returns `0`.
 *
 * @remarks
 * The monitor never stops once started. This is intentional to keep the implementation simple
 * and avoid tracking login/logout state to start/stop it. The performance impact is negligible
 * since it only reads from localStorage and does an integer comparison on each tick.
 * This has been moved to a separate utility function to make it more testable and to decouple it from the AuthService implementation.
 */
export const startTokenExpirationMonitor = ({
  checkIntervalMs,
  forceLogoutMs,
  getTimeUntilExpiration,
  onExpired,
  onValid,
}: {
  checkIntervalMs: number;
  forceLogoutMs: number;
  getTimeUntilExpiration: () => number;
  onExpired: () => void;
  onValid: () => void;
}): Subscription =>
  interval(checkIntervalMs).subscribe(() => {
    const timeUntilExpiry = getTimeUntilExpiration();

    if (timeUntilExpiry === Infinity) {
      // Strategy doesn't require expiration monitoring
      return;
    }

    // Mark the session as valid whenever the token hasn't actually expired yet.
    // This covers the edge case where the app boots with a token inside the
    // force-logout window (0 < timeUntilExpiry <= forceLogoutMs): the token is
    // still valid, so the session should be considered active before forcing logout.
    if (timeUntilExpiry > 0) {
      onValid();
    }

    if (timeUntilExpiry <= forceLogoutMs) {
      onExpired();
    }
  });
