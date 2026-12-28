import { AxiosError, AxiosHeaders } from 'axios';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';

const testDir = await vi.hoisted(async () => {
  const { createTempDbDir } = await import('../test-utils/db.js');
  return createTempDbDir('saxo-client-test');
});
const { get, post } = vi.hoisted(() => ({ get: vi.fn(), post: vi.fn() }));
vi.mock('axios', async (original) => {
  const actual = await original<typeof import('axios')>();
  return { ...actual, default: Object.assign(actual.default, { create: () => ({ post, get }) }) };
});

import { db, sqlite } from '../db/connection.js';
import { closeAndRemove, migrateTestDb } from '../test-utils/db.js';
import { safeError } from '../utils/safe-error.js';
import { saxoClient, SaxoTokenError } from './saxo.client.js';

const SENTINEL = 'sentinel-app-secret-0123456789';

/** The page Saxo's live token endpoint returned for a wrong secret, trimmed. */
const UNAUTHORIZED_PAGE = `<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Strict//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-strict.dtd">
<html xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta http-equiv="Content-Type" content="text/html; charset=iso-8859-1"/>
<title>401 - Unauthorized: Access is denied due to invalid credentials.</title>
</head>
<body><h2>401 - Unauthorized: Access is denied due to invalid credentials.</h2></body>
</html>`;

function refusal(status: number, data: unknown): AxiosError {
  const headers = new AxiosHeaders({ Authorization: `Basic ${SENTINEL}` });
  return new AxiosError('Request failed', 'ERR_BAD_REQUEST', { headers }, null, {
    status, statusText: '', headers: {}, config: { headers }, data,
  });
}

async function exchangeError(): Promise<SaxoTokenError> {
  const err = await saxoClient.exchangeCode('code').catch((e: unknown) => e);
  expect(err).toBeInstanceOf(SaxoTokenError);
  return err as SaxoTokenError;
}

beforeAll(() => migrateTestDb(db));
let clock = Date.UTC(2026, 0, 1);
beforeEach(() => {
  // Simulated time must advance across tests as the client throttles consecutive portfolio requests.
  clock += 24 * 3_600_000;
  vi.useFakeTimers({ now: clock });
  saxoClient.disconnect();
  get.mockResolvedValue({ data: { ok: true } });
  vi.stubEnv('SAXO_APP_KEY', 'app-key');
  vi.stubEnv('SAXO_APP_SECRET', SENTINEL);
  vi.stubEnv('SAXO_ENVIRONMENT', 'live');
});
afterEach(() => {
  post.mockReset();
  get.mockReset();
  vi.useRealTimers();
  vi.unstubAllEnvs();
});
afterAll(() => closeAndRemove(sqlite, testDir));

it.each([
  [401, UNAUTHORIZED_PAGE],
  [400, { error: 'invalid_grant' }],
  [502, 'x'.repeat(65_536)],
])('reports HTTP %i without upstream bodies', async (status, data) => {
  post.mockRejectedValue(refusal(status, data));
  const err = await exchangeError();
  expect(err.status).toBe(status);
  expect(err.message).toBe(`Saxo token request failed: ${status}`);
});

it('does not echo URLs or credentials on a transport failure', async () => {
  post.mockRejectedValue(new AxiosError(`timeout at https://test.invalid/${SENTINEL}`, 'ECONNABORTED'));
  const err = await exchangeError();
  expect(err.status).toBeNull();
  expect(err.message).toBe('Saxo token request failed: no response');
});

it('keeps the secret out of the error, also when Saxo echoes it', async () => {
  post.mockRejectedValue(refusal(401, { error: `unknown client ${SENTINEL}` }));
  const err = await exchangeError();
  expect(err.message).toBe('Saxo token request failed: 401');
  expect(err.cause).toBeUndefined();
  expect(JSON.stringify(safeError(err))).not.toContain(SENTINEL);
});

function tokens(n: number) {
  return { data: { access_token: `access-${n}`, expires_in: 1200, refresh_token: `refresh-${n}`, refresh_token_expires_in: 3600 } };
}

async function signIn() {
  post.mockResolvedValueOnce(tokens(1));
  await saxoClient.exchangeCode('code');
  post.mockClear();
}

it('keeps an idle server connected through successive rotations and stops on shutdown', async () => {
  const stop = saxoClient.startAutoRefresh();
  await signIn();
  post.mockResolvedValueOnce(tokens(2)).mockResolvedValueOnce(tokens(3));
  await vi.advanceTimersByTimeAsync(19 * 60_000 - 1);
  expect(post).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(post).toHaveBeenCalledOnce();
  expect(post.mock.calls[0][1].get('refresh_token')).toBe('refresh-1');
  expect(post.mock.calls[0][2]).toMatchObject({ signal: expect.any(AbortSignal), maxRedirects: 0 });
  expect((await saxoClient.getStatus()).refreshTokenExpiresAt).toBe(new Date(Date.now() + 3_600_000).toISOString());
  await vi.advanceTimersByTimeAsync(19 * 60_000);
  expect(post.mock.calls[1][1].get('refresh_token')).toBe('refresh-2');
  expect(get).not.toHaveBeenCalled();
  stop();
  await vi.advanceTimersByTimeAsync(20 * 60_000);
  expect(post).toHaveBeenCalledTimes(2);
});

it('shares a startup refresh with a manual request and uses the new bearer token', async () => {
  await signIn();
  vi.setSystemTime(Date.now() + 25 * 60_000);
  post.mockResolvedValueOnce(tokens(2));
  saxoClient.startAutoRefresh();
  await expect(saxoClient.get('/port/v1/clients/me')).resolves.toEqual({ ok: true });
  expect(post).toHaveBeenCalledOnce();
  expect(get.mock.calls[0][1].headers.Authorization).toBe('Bearer access-2');
});

it('does not use a locked, expired or wrong-environment session', async () => {
  await signIn();
  vi.setSystemTime(Date.now() + 25 * 60_000);
  vi.stubEnv('SAXO_ENVIRONMENT', 'sim');
  saxoClient.startAutoRefresh();
  expect(await saxoClient.getStatus()).toMatchObject({ connected: false, environment: 'sim' });
  await expect(saxoClient.get('/port/v1/clients/me')).rejects.toThrow('Reconnect');
  vi.stubEnv('SAXO_ENVIRONMENT', 'live');
  vi.stubEnv('SAXO_APP_SECRET', '');
  await vi.advanceTimersByTimeAsync(30_000);
  vi.stubEnv('SAXO_APP_SECRET', SENTINEL);
  vi.setSystemTime(Date.now() + 34 * 60_000);
  await vi.advanceTimersByTimeAsync(30_000);
  expect((await saxoClient.getStatus()).refreshTokenExpired).toBe(true);
  await expect(saxoClient.get('/port/v1/clients/me')).rejects.toThrow('Reconnect');
  expect(post).not.toHaveBeenCalled();
});

it('backs off after an outage, retries the same grant, then clears the safe error', async () => {
  await signIn();
  vi.setSystemTime(Date.now() + 20 * 60_000);
  post.mockRejectedValueOnce(refusal(503, SENTINEL)).mockResolvedValueOnce(tokens(2));
  saxoClient.startAutoRefresh();
  await vi.advanceTimersByTimeAsync(29_999);
  expect(post).toHaveBeenCalledOnce();
  expect(await saxoClient.getStatus()).toMatchObject({ refreshTokenExpired: false, lastError: 'Saxo renewal failed. Retry shortly.' });
  await vi.advanceTimersByTimeAsync(1);
  expect(post.mock.calls[1][1].get('refresh_token')).toBe('refresh-1');
  expect((await saxoClient.getStatus()).lastError).toBeNull();
});

it.each([400, 401, 403])('stops trying a rejected grant after HTTP %i', async (status) => {
  await signIn();
  vi.setSystemTime(Date.now() + 20 * 60_000);
  post.mockRejectedValue(refusal(status, { error: 'refresh-1', client: SENTINEL }));
  saxoClient.startAutoRefresh();
  await vi.advanceTimersByTimeAsync(5 * 60_000);
  expect(post).toHaveBeenCalledOnce();
  const state = await saxoClient.getStatus();
  expect(state.refreshTokenExpired).toBe(true);
  expect(state.lastError).toContain('Reconnect');
  expect(JSON.stringify(state)).not.toMatch(/sentinel|refresh-1|access-1/);
});

it.each([
  { expires_in: -1 }, { refresh_token_expires_in: 0 }, { refresh_token_expires_in: 31_536_001 },
  { refresh_token: '' }, { access_token: 'a\nb' },
])(
  'rejects malformed token data without storing it (%o)', async (invalid) => {
    post.mockResolvedValueOnce({ data: { ...tokens(1).data, ...invalid } });
    await exchangeError();
    expect((await saxoClient.getStatus()).connected).toBe(false);
  }
);

it('does not overwrite newer consent if a renewal finishes late', async () => {
  await signIn();
  vi.setSystemTime(Date.now() + 20 * 60_000);
  post.mockImplementationOnce(async () => {
    post.mockResolvedValueOnce(tokens(3));
    await saxoClient.exchangeCode('new-consent');
    return tokens(2);
  });
  saxoClient.startAutoRefresh();
  await vi.advanceTimersByTimeAsync(0);
  expect((await saxoClient.getStatus()).lastError).toBeNull();
  await saxoClient.get('/port/v1/clients/me');
  expect(get.mock.calls[0][1].headers.Authorization).toBe('Bearer access-3');
});

it('prevents a second process rotating the same grant while the request is in flight', async () => {
  await signIn();
  vi.setSystemTime(Date.now() + 20 * 60_000);
  sqlite.prepare('UPDATE saxo_tokens SET updated_at = ?').run(new Date().toISOString());
  post.mockResolvedValueOnce(tokens(2));
  saxoClient.startAutoRefresh();
  await vi.advanceTimersByTimeAsync(29_999);
  expect(post).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(post).toHaveBeenCalledOnce();
});

it('does not carry credentials into portfolio errors', async () => {
  await signIn();
  get.mockRejectedValueOnce(refusal(500, `Bearer access-1 ${SENTINEL}`));
  const err = await saxoClient.get('/port/v1/clients/me').catch((e: unknown) => e);
  expect(err).toBeInstanceOf(Error);
  expect((err as Error).cause).toBeUndefined();
  expect(JSON.stringify(safeError(err))).not.toMatch(/sentinel|access-1/);
});

it('renews an unexpectedly rejected bearer once and retries the same GET', async () => {
  await signIn();
  get.mockRejectedValueOnce(refusal(401, SENTINEL));
  post.mockResolvedValueOnce(tokens(2));
  const result = saxoClient.get('/port/v1/clients/me');
  await vi.advanceTimersByTimeAsync(250);
  expect(await result).toEqual({ ok: true });
  expect(get).toHaveBeenCalledTimes(2);
  expect(post).toHaveBeenCalledOnce();
  expect(get.mock.calls[1][1].headers.Authorization).toBe('Bearer access-2');
  expect((await saxoClient.getStatus()).refreshTokenExpired).toBe(false);
});

it('requests sign-in after the new access token is also rejected', async () => {
  await signIn();
  get.mockRejectedValue(refusal(401, SENTINEL));
  post.mockResolvedValueOnce(tokens(2));
  const result = expect(saxoClient.get('/port/v1/clients/me')).rejects.toThrow('Reconnect');
  await vi.advanceTimersByTimeAsync(250);
  await result;
  expect(get).toHaveBeenCalledTimes(2);
  expect(post).toHaveBeenCalledOnce();
  expect((await saxoClient.getStatus()).refreshTokenExpired).toBe(true);
});

it('renews before the shorter grant expires even when the access token lasts longer', async () => {
  post.mockResolvedValueOnce({ data: { ...tokens(1).data, refresh_token_expires_in: 300 } });
  await saxoClient.exchangeCode('code');
  saxoClient.startAutoRefresh();
  post.mockResolvedValueOnce({ data: { ...tokens(2).data, refresh_token_expires_in: 31_536_000 } });
  await vi.advanceTimersByTimeAsync(239_999);
  expect(post).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(1);
  expect(post).toHaveBeenCalledTimes(2);
  expect((await saxoClient.getStatus()).refreshTokenExpiresAt).toBe(new Date(Date.now() + 31_536_000_000).toISOString());
});

it('stops after a malformed success so a possibly rotated grant is never reused', async () => {
  await signIn();
  vi.setSystemTime(Date.now() + 20 * 60_000);
  post.mockResolvedValue({ data: { access_token: SENTINEL } });
  saxoClient.startAutoRefresh();
  await vi.advanceTimersByTimeAsync(5 * 60_000);
  expect(post).toHaveBeenCalledOnce();
  const status = await saxoClient.getStatus();
  expect(status.refreshTokenExpired).toBe(true);
  expect(JSON.stringify(status)).not.toContain(SENTINEL);
});

it('resumes idle renewal when the app keys are unlocked after a restart', async () => {
  await signIn();
  vi.setSystemTime(Date.now() + 20 * 60_000);
  vi.stubEnv('SAXO_APP_SECRET', '');
  saxoClient.startAutoRefresh();
  await vi.advanceTimersByTimeAsync(60_000);
  expect(post).not.toHaveBeenCalled();
  vi.stubEnv('SAXO_APP_SECRET', SENTINEL);
  post.mockResolvedValueOnce(tokens(2));
  await vi.advanceTimersByTimeAsync(30_000);
  expect(post).toHaveBeenCalledOnce();
  expect((await saxoClient.getStatus()).refreshTokenExpired).toBe(false);
});
