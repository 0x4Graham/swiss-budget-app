/**
 * Saxo Bank OpenAPI client — READ ONLY.
 *
 * Only ever issues GETs against the portfolio and reference-data service
 * groups. There is no write path here, and the registered application should
 * hold Read claims only, so no code change can accidentally place an order.
 *
 * ── Auth ────────────────────────────────────────────────────────────────────
 * OAuth 2.0 authorization code grant. The one-time browser consent produces a
 * refresh token; everything after that is headless.
 *
 * The critical detail is that **Saxo rotates refresh tokens**: every refresh
 * returns a new one and invalidates the previous. Two processes refreshing at
 * once therefore invalidate each other and force a manual re-auth. Refreshes
 * share one promise in the server. An atomic update also guards the row
 * against a CLI refresh or new browser consent while the request is in flight.
 *
 * ── Rate limits ─────────────────────────────────────────────────────────────
 * 120 requests/min per session per service group; a breach returns 429. Our
 * sync is ~5 requests, so the throttle here exists to stay polite during
 * instrument backfills rather than because we expect to approach the ceiling.
 * Identical requests within 15s return 409 unless given a unique x-request-id,
 * so every request carries one.
 */
import axios, { type AxiosInstance, AxiosError } from 'axios';
import { randomUUID } from 'crypto';
import { db } from '../db/connection.js';
import * as schema from '../db/schema.js';
import { and, eq } from 'drizzle-orm';
import { z } from 'zod';
import { logger } from '../utils/logger.js';
import { config } from '../config.js';

const ENVIRONMENTS = {
  live: {
    gateway: 'https://gateway.saxobank.com/openapi',
    auth: 'https://live.logonvalidation.net',
  },
  sim: {
    gateway: 'https://gateway.saxobank.com/sim/openapi',
    auth: 'https://sim.logonvalidation.net',
  },
} as const;

export type SaxoEnvironment = keyof typeof ENVIRONMENTS;

/** The single row all token state lives in — see the schema comment. */
const TOKEN_ROW_ID = 1;

/** Refresh this long before actual expiry, so a sync never races the boundary. */
const EXPIRY_SKEW_MS = 60_000;
// Reserve one check interval for a token request, leaving five seconds for local persistence.
const CHECK_INTERVAL_MS = EXPIRY_SKEW_MS / 2;
const TOKEN_TIMEOUT_MS = CHECK_INTERVAL_MS - 5_000;

/** Minimum gap between requests. 120/min is the ceiling; this sits well under. */
const MIN_REQUEST_INTERVAL_MS = 250;

export interface SaxoConfig {
  appKey: string;
  appSecret: string;
  redirectUri: string;
  environment: SaxoEnvironment;
}

export function loadSaxoConfig(): SaxoConfig | null {
  const { SAXO_APP_KEY: appKey, SAXO_APP_SECRET: appSecret, SAXO_ENVIRONMENT: environment, SAXO_REDIRECT_URI } = config();
  if (!appKey || !appSecret) return null;
  return {
    appKey,
    appSecret,
    redirectUri: SAXO_REDIRECT_URI ?? 'http://localhost:3001/api/saxo/callback',
    environment,
  };
}

type TokenRow = typeof schema.saxoTokens.$inferSelect;

// Saxo supplies both lifetimes in seconds. Bound the expiry before converting to ISO dates.
const lifetime = z.number().int().positive().max(31_536_000);
const credential = z.string().regex(/^[!-~]+$/);
const tokenResponse = z.object({
  access_token: credential,
  expires_in: lifetime,
  refresh_token: credential,
  refresh_token_expires_in: lifetime,
});
type TokenResponse = z.infer<typeof tokenResponse>;

function refreshExpired(row: TokenRow): boolean {
  return !(Date.parse(row.refreshTokenExpiresAt ?? '') > Date.now());
}

function storedTokens() {
  return db.select().from(schema.saxoTokens).where(eq(schema.saxoTokens.id, TOKEN_ROW_ID)).get();
}

type Session = Pick<TokenRow, 'updatedAt'> & { refreshToken: string };

// A new sign-in or a key change takes precedence over any late success or failure.
function updateSession(session: Session, values: Partial<TokenRow>): boolean {
  const table = schema.saxoTokens;
  try {
    return db.update(table).set(values).where(and(
      eq(table.id, TOKEN_ROW_ID),
      eq(table.updatedAt, session.updatedAt),
      eq(table.refreshToken, session.refreshToken),
    )).run().changes === 1;
  } catch {
    // The database driver can include bound parameters in its error.
    throw new Error('Could not update the Saxo session.');
  }
}

const RECONNECT = 'Saxo session ended. Reconnect in Settings.';
const RETRY = 'Saxo renewal failed. Retry shortly.';

function endSession(session: Session) {
  const stamp = new Date().toISOString();
  updateSession(session, { lastError: RECONNECT, updatedAt: stamp, refreshTokenExpiresAt: stamp });
}

export class SaxoNotConnectedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SaxoNotConnectedError';
  }
}

/** Never propagate an upstream body, request or cause. Each may contain credentials. */
export class SaxoTokenError extends Error {
  constructor(readonly status: number | null) {
    super(status === 200 ? 'Invalid Saxo token response' : `Saxo token request failed: ${status ?? 'no response'}`);
    this.name = 'SaxoTokenError';
  }
}

class SaxoClient {
  private http: AxiosInstance;
  /** Serialises refreshes so a rotated token is never used by two callers. */
  private refreshInFlight: Promise<string> | null = null;
  private lastRequestAt = 0;

  constructor() {
    this.http = axios.create({ timeout: 30_000 });
  }

  isConfigured(): boolean {
    return loadSaxoConfig() !== null;
  }

  private config(): SaxoConfig {
    const cfg = loadSaxoConfig();
    if (!cfg) {
      throw new SaxoNotConnectedError(
        'The Saxo app key and secret are not set. Register an app at developer.saxo, then add them under API Keys in Settings.'
      );
    }
    return cfg;
  }

  private urls() {
    return ENVIRONMENTS[this.config().environment];
  }

  // ── OAuth ─────────────────────────────────────────────────────────────────

  /** Browser URL for the one-time consent step. `state` guards against CSRF. */
  buildAuthorizationUrl(state: string): string {
    const cfg = this.config();
    const params = new URLSearchParams({
      response_type: 'code',
      client_id: cfg.appKey,
      redirect_uri: cfg.redirectUri,
      state,
    });
    return `${this.urls().auth}/authorize?${params.toString()}`;
  }

  /** Exchange the authorization code for the first token pair. */
  async exchangeCode(code: string): Promise<void> {
    const cfg = this.config();
    const body = new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: cfg.redirectUri,
    });
    const token = await this.postToken(body);
    this.persistTokens(token);
    logger.info({ environment: cfg.environment }, 'Saxo connected — refresh token stored');
  }

  private async postToken(body: URLSearchParams): Promise<TokenResponse> {
    const cfg = this.config();
    // Credentials go in the Basic header rather than the body — Saxo accepts
    // both, and this keeps the secret out of any body logging.
    let token: TokenResponse;
    const basic = Buffer.from(`${cfg.appKey}:${cfg.appSecret}`).toString('base64');
    try {
      const { data } = await this.http.post<unknown>(`${this.urls().auth}/token`, body, {
        signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
        maxRedirects: 0,
        // A pair of bearer tokens and metadata comfortably fit in 64 KiB.
        maxContentLength: 64 * 1024,
        headers: {
          Authorization: `Basic ${basic}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
      });
      const parsed = tokenResponse.safeParse(data);
      if (!parsed.success) throw new SaxoTokenError(200);
      token = parsed.data;
    } catch (err) {
      if (err instanceof SaxoTokenError) throw err;
      throw new SaxoTokenError(err instanceof AxiosError ? err.response?.status ?? null : null);
    }
    const now = loadSaxoConfig();
    if (now?.appKey !== cfg.appKey || now.appSecret !== cfg.appSecret || now.environment !== cfg.environment) {
      // disconnect() already ran; storing these tokens would bring the old app's connection back.
      throw new Error('The Saxo app key or secret changed during the request');
    }
    return token;
  }

  private persistTokens(token: TokenResponse, previous?: Session): void {
    const now = Date.now();
    const row = {
      accessToken: token.access_token,
      accessTokenExpiresAt: new Date(now + token.expires_in * 1000).toISOString(),
      refreshToken: token.refresh_token,
      refreshTokenExpiresAt: new Date(now + token.refresh_token_expires_in * 1000).toISOString(),
      environment: this.config().environment,
      lastRefreshedAt: new Date(now).toISOString(),
      lastError: null,
      updatedAt: new Date(now).toISOString(),
    };
    if (previous) {
      if (!updateSession(previous, row)) throw new SaxoNotConnectedError('Saxo session changed during renewal.');
      return;
    }
    const table = schema.saxoTokens;
    try {
      db.insert(table).values({ id: TOKEN_ROW_ID, ...row })
        .onConflictDoUpdate({ target: table.id, set: row }).run();
    } catch {
      throw new SaxoNotConnectedError('Could not save Saxo session. Reconnect in Settings.');
    }
  }

  /** Forget the tokens: Saxo issues them to one app, so they are useless once its key or secret changes. */
  disconnect(): void {
    db.delete(schema.saxoTokens).run();
  }

  async getStatus(): Promise<{
    configured: boolean;
    connected: boolean;
    environment: string | null;
    accessTokenExpiresAt: string | null;
    refreshTokenExpiresAt: string | null;
    refreshTokenExpired: boolean;
    lastRefreshedAt: string | null;
    lastError: string | null;
    /** Where to start the sign-in: the consent cookie must be set on the host Saxo returns to. */
    connectUrl: string | null;
  }> {
    const cfg = loadSaxoConfig();
    const stored = storedTokens();
    const row = stored?.environment === cfg?.environment ? stored : undefined;
    const expired = row ? refreshExpired(row) : false;
    return {
      configured: cfg !== null,
      connected: Boolean(row?.refreshToken),
      environment: cfg?.environment ?? null,
      accessTokenExpiresAt: row?.accessTokenExpiresAt ?? null,
      refreshTokenExpiresAt: row?.refreshTokenExpiresAt ?? null,
      refreshTokenExpired: expired,
      lastRefreshedAt: row?.lastRefreshedAt ?? null,
      lastError: row?.lastError ? (expired ? RECONNECT : RETRY) : null,
      connectUrl: cfg && URL.canParse('connect', cfg.redirectUri) ? new URL('connect', cfg.redirectUri).href : null,
    };
  }

  /** The server owns this timer. CLI tools and imports must never start another one. */
  startAutoRefresh(): () => void {
    const check = async () => {
      try {
        const row = storedTokens();
        if (!row?.refreshToken || refreshExpired(row) || row.environment !== loadSaxoConfig()?.environment) return;
        await this.accessToken(row);
      } catch {
        // A rejected grant is marked expired. Transient errors retry only within the grant's lifetime.
        logger.warn('Saxo session renewal failed. Check the connection in Settings.');
      }
    };
    void check();
    const timer = setInterval(check, CHECK_INTERVAL_MS);
    timer.unref();
    return () => clearInterval(timer);
  }

  private async accessToken(row = storedTokens(), rejectedToken?: string): Promise<string> {
    if (!row?.refreshToken || row.environment !== this.config().environment || refreshExpired(row)) {
      throw new SaxoNotConnectedError('Reconnect to Saxo in Settings to renew access.');
    }
    const expiresAt = Math.min(Date.parse(row.accessTokenExpiresAt ?? ''), Date.parse(row.refreshTokenExpiresAt ?? ''));
    if (row.accessToken && row.accessToken !== rejectedToken && expiresAt - EXPIRY_SKEW_MS > Date.now()) return row.accessToken;
    if (this.refreshInFlight) return this.refreshInFlight;

    this.refreshInFlight = this.refreshAccessToken(row, row.refreshToken).finally(() => {
      this.refreshInFlight = null;
    });
    return this.refreshInFlight;
  }

  private async refreshAccessToken(row: TokenRow, refreshToken: string): Promise<string> {
    const now = Date.now();
    // A successful exchange sets both timestamps together. Advance updatedAt alone to
    // reserve this rotation across processes until the request times out.
    if (row.updatedAt !== row.lastRefreshedAt && now - Date.parse(row.updatedAt) < CHECK_INTERVAL_MS) {
      throw new Error('Saxo is renewing access. Retry shortly.');
    }
    const updatedAt = new Date(now === Date.parse(row.updatedAt) ? now + 1 : now).toISOString();
    if (!updateSession({ refreshToken, updatedAt: row.updatedAt }, { updatedAt })) {
      throw new Error('Saxo session changed. Retry shortly.');
    }

    const session = { refreshToken, updatedAt };
    const body = new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: refreshToken,
      redirect_uri: this.config().redirectUri,
    });
    try {
      const token = await this.postToken(body);
      this.persistTokens(token, session);
      logger.info('Saxo access token refreshed');
      return token.access_token;
    } catch (err) {
      // Do not retry a refused grant or reuse a rotated token after an invalid success response.
      if (err instanceof SaxoTokenError && [200, 400, 401, 403].includes(err.status ?? 0)) {
        endSession(session);
        throw new SaxoNotConnectedError(RECONNECT);
      }
      updateSession(session, { lastError: RETRY, updatedAt: new Date().toISOString() });
      if (err instanceof SaxoTokenError) throw new Error(RETRY, { cause: err });
      throw err;
    }
  }

  // ── REST ──────────────────────────────────────────────────────────────────

  private async throttle(): Promise<void> {
    const wait = this.lastRequestAt + MIN_REQUEST_INTERVAL_MS - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    this.lastRequestAt = Date.now();
  }

  /** Authenticated GET against the OpenAPI gateway. Read-only by construction. */
  async get<T>(path: string, params?: Record<string, string | number | undefined>): Promise<T> {
    const url = `${this.urls().gateway}${path.startsWith('/') ? path : `/${path}`}`;
    let token = await this.accessToken();
    // A gateway can reject an access token before its reported expiry. Retry once
    // with the replacement, sharing any rotation already started by the timer.
    for (let attempt = 0; attempt < 2; attempt++) {
      await this.throttle();
      try {
        const { data } = await this.http.get<T>(url, {
          params,
          maxRedirects: 0,
          signal: AbortSignal.timeout(30_000),
          headers: { Authorization: `Bearer ${token}`, 'x-request-id': randomUUID() },
        });
        return data;
      } catch (err) {
        const status = err instanceof AxiosError ? err.response?.status : undefined;
        if (status !== 401) {
          const message = status === 429 ? 'Saxo rate limit reached. Retry shortly.'
            : `Saxo portfolio request failed: ${status ?? 'no response'}`;
          // eslint-disable-next-line preserve-caught-error -- the original error contains the bearer token.
          throw new Error(message);
        }
        if (attempt === 0) token = await this.accessToken(storedTokens(), token);
      }
    }
    const row = storedTokens();
    if (row?.accessToken === token && row.refreshToken) {
      endSession({ refreshToken: row.refreshToken, updatedAt: row.updatedAt });
    }
    throw new SaxoNotConnectedError(RECONNECT);
  }
}

export const saxoClient = new SaxoClient();
