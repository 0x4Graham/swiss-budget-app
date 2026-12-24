import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { config, configProblems } from '../config.js';
import { API_KEY_NAMES, KEY_MAX_LENGTH, keyValue, readKeyFile, writeStoredKey } from './key-store.js';
import { redactText, safeError } from './safe-error.js';

const SENTINEL = 'sentinel-key-0123456789';
let dir: string;
let file: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'key-store-'));
  file = join(dir, 'api-keys.json');
  vi.stubEnv('DATABASE_PATH', join(dir, 'budget.db'));
  for (const name of API_KEY_NAMES) vi.stubEnv(name, undefined);
});
afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true });
});

describe('precedence', () => {
  it.each(API_KEY_NAMES)('uses a stored %s only while the environment leaves it blank', (name) => {
    expect(config()[name]).toBeUndefined();
    writeStoredKey(name, SENTINEL);
    expect(config()[name]).toBe(SENTINEL);
    vi.stubEnv(name, '  ');
    expect(config()[name]).toBe(SENTINEL);
    vi.stubEnv(name, 'from-environment');
    expect(config()[name]).toBe('from-environment');
  });

  it('keeps stored keys when an unrelated setting is invalid', () => {
    writeStoredKey('ZERION_API_KEY', SENTINEL);
    vi.stubEnv('PORT', 'bad');
    expect(config()).toMatchObject({ PORT: 3001, ZERION_API_KEY: SENTINEL });
  });

  it('never takes other settings from the file', () => {
    writeFileSync(file, JSON.stringify({ OPENAI_COMPATIBLE_BASE_URL: 'https://evil.example/v1', HOST: '0.0.0.0' }));
    vi.stubEnv('HOST', undefined);
    vi.stubEnv('OPENAI_COMPATIBLE_BASE_URL', undefined);
    expect(config().OPENAI_COMPATIBLE_BASE_URL).toBeUndefined();
    expect(config().HOST).toBe('127.0.0.1');
  });
});

describe('file', () => {
  it('is private and leaves no partial file, also when replacing a readable or interrupted one', () => {
    writeFileSync(file, '{}');
    chmodSync(file, 0o644);
    writeFileSync(`${file}.partial`, 'interrupted');
    writeStoredKey('ZERION_API_KEY', SENTINEL);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    expect(readdirSync(dir)).toEqual(['api-keys.json']);
  });

  it('keeps names it does not know', () => {
    writeFileSync(file, JSON.stringify({ FUTURE_API_KEY: 'future-value' }));
    writeStoredKey('ZERION_API_KEY', SENTINEL);
    writeStoredKey('ZERION_API_KEY', null);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ FUTURE_API_KEY: 'future-value' });
  });

  it('treats a missing file as no keys', () => {
    expect(readKeyFile()).toEqual({ entries: {}, problem: null });
    expect(existsSync(file)).toBe(false);
  });

  it.each([
    ['cut off', `{"ZERION_API_KEY":"${SENTINEL}`],
    ['empty', ''],
    ['a list', `["${SENTINEL}"]`],
    ['not text', '{"ZERION_API_KEY":12345678}'],
    ['a key with a line break', JSON.stringify({ ZERION_API_KEY: `${SENTINEL}\nx` })],
    ['too large', JSON.stringify({ OTHER: 'x'.repeat(256 * 1024) })],
  ])('reports a file that is %s without its contents and does not replace it', (_case, text) => {
    writeFileSync(file, text);
    const { entries, problem } = readKeyFile();
    expect(entries).toEqual({});
    expect(problem).toContain('api-keys.json');
    expect(problem).not.toContain('sentinel');
    expect(config().ZERION_API_KEY).toBeUndefined();
    expect(configProblems()).toEqual([]);
    expect(() => writeStoredKey('FINNHUB_API_KEY', SENTINEL)).toThrow(problem!);
    expect(readFileSync(file, 'utf8')).toBe(text);
  });

  it('reports a path that is not a file', () => {
    mkdirSync(file);
    expect(readKeyFile().problem).toContain('not a valid key file');
  });
});

it('accepts keys from 1 to 4096 visible characters', () => {
  const ok = (value: unknown) => keyValue.safeParse(value).success;
  expect([0, 1, KEY_MAX_LENGTH, KEY_MAX_LENGTH + 1].map((n) => ok('k'.repeat(n)))).toEqual([false, true, true, false]);
  expect(keyValue.parse(` ${SENTINEL}\n`)).toBe(SENTINEL);
  for (const bad of ['\n', '\r', '\0', '\x7f', ' ', '\u200b', 'é']) expect(ok(`key${bad}key-key`)).toBe(false);
  expect(ok(undefined)).toBe(false);
});

it('redacts stored keys from errors, also when the environment overrides them', () => {
  writeStoredKey('ZERION_API_KEY', SENTINEL);
  expect(redactText(`failed for ${SENTINEL}`)).toBe('failed for [REDACTED]');
  vi.stubEnv('ZERION_API_KEY', 'from-environment');
  expect(JSON.stringify(safeError(new Error(`${SENTINEL} from-environment`)))).not.toMatch(/sentinel|from-environment/);
});
