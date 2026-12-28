import type { SaxoStatus } from '@/api/settings';

/** Match the server's consent state TTL. */
export const SAXO_CONSENT_WINDOW_MS = 10 * 60_000;

/** Check until the browser sign-in and its portfolio sync finish. */
export const SAXO_STATUS_POLL_MS = 3_000;

export function isSaxoConnected(status: SaxoStatus | undefined): boolean {
  return Boolean(status?.configured && status.connected && !status.refreshTokenExpired);
}

/** During normal use check again at expiry, since the server can renew the token in the meantime. */
export function saxoStatusPollInterval(
  status: SaxoStatus | undefined,
  waitingSince: number | null,
  now: number,
): number | false {
  if (status && !status.configured) return false;
  if (isSaxoConnected(status) && !status?.syncing) {
    const expires = Date.parse(status?.refreshTokenExpiresAt ?? '');
    if (!Number.isFinite(expires)) return false;
    // Clamp to a valid browser timer, including when browser and server clocks differ.
    return Math.min(2_147_483_647, Math.max(SAXO_STATUS_POLL_MS, expires - now));
  }
  if (waitingSince === null || now - waitingSince >= SAXO_CONSENT_WINDOW_MS) return false;
  return SAXO_STATUS_POLL_MS;
}
