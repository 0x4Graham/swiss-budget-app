/**
 * API keys entered in Settings.
 *
 * They live in a plaintext JSON file next to the database, readable only by the server's
 * user (the same protection as .env). The file is read on each use, so a change reaches the
 * running server and separately started scripts without a restart.
 *
 * The logger redacts these keys, so this module must not import it.
 */
import { readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { z } from 'zod';
import type { Config } from '../config.js';

/**
 * The only settings that can be changed in the app; Settings shows them in this order.
 * Never add a URL, model or access setting: a changed URL could send a key to another host.
 */
export const API_KEYS = {
  FINNHUB_API_KEY: { label: 'Finnhub', note: 'Share prices. Yahoo is used without it.' },
  ZERION_API_KEY: { label: 'Zerion', note: 'Crypto wallets. Zerion receives your wallet addresses.' },
  ANTHROPIC_API_KEY: { label: 'Anthropic', note: 'Portfolio committee. Ratings send holding details to Anthropic and are billed to this key.' },
  OPENAI_COMPATIBLE_API_KEY: { label: 'OpenAI-compatible model', note: 'Budget AI, only if your model server asks for a key.' },
  SAXO_APP_KEY: { label: 'Saxo app key', note: 'Changing it disconnects Saxo, and you need to connect again.' },
  SAXO_APP_SECRET: { label: 'Saxo app secret', note: 'Changing it disconnects Saxo, and you need to connect again.' },
} satisfies Partial<Record<keyof Config, { label: string; note: string }>>;

export type ApiKeyName = keyof typeof API_KEYS;
export const API_KEY_NAMES = Object.keys(API_KEYS) as ApiKeyName[];

export const KEY_FILE = 'api-keys.json';
/** Leaves room for JWT bearer tokens while staying well below common 8 KiB header limits. */
export const KEY_MAX_LENGTH = 4096;
const FILE_MAX_BYTES = 256 * 1024;

/** Visible ASCII only: HTTP headers accept it, and anything else is a copying mistake. */
export const keyValue = z.string().trim().min(1).max(KEY_MAX_LENGTH).regex(/^[\x21-\x7e]+$/);

/** Names from a newer version are kept, so a rollback does not lose them. */
const fileSchema = z.record(z.string(), z.string()).refine(
  (entries) => API_KEY_NAMES.every((name) => !Object.hasOwn(entries, name) || keyValue.safeParse(entries[name]).success),
);

interface KeyFile {
  entries: Record<string, string>;
  /** Why the file is unusable, without its contents. */
  problem: string | null;
}

function keyFilePath(): string {
  return join(dirname(resolve(process.env.DATABASE_PATH || './data/budget.db')), KEY_FILE);
}

function unusable(reason: string): KeyFile {
  return { entries: {}, problem: `${KEY_FILE} next to the database ${reason}. Its keys are not used. Repair or delete the file.` };
}

export function readKeyFile(): KeyFile {
  const path = keyFilePath();
  let text: string;
  try {
    const stat = statSync(path, { throwIfNoEntry: false });
    if (!stat) return { entries: {}, problem: null };
    if (!stat.isFile() || stat.size > FILE_MAX_BYTES) return unusable('is not a valid key file');
    text = readFileSync(path, 'utf8');
  } catch {
    return unusable('cannot be read');
  }
  try {
    return { entries: fileSchema.parse(JSON.parse(text)), problem: null };
  } catch {
    // The parser's own message quotes the file.
    return unusable('is not a valid key file');
  }
}

export function isSetByEnvironment(name: ApiKeyName): boolean {
  return Boolean(process.env[name]?.trim());
}

/** Stored keys that apply, which excludes those set by the environment. */
export function storedKeys(): Partial<Record<ApiKeyName, string>> {
  const { entries } = readKeyFile();
  return Object.fromEntries(
    API_KEY_NAMES.filter((name) => Object.hasOwn(entries, name) && !isSetByEnvironment(name)).map((name) => [name, entries[name]]),
  );
}

/** Store a checked value, or remove the key when it is null. Refuses to replace an unusable file. */
export function writeStoredKey(name: ApiKeyName, value: string | null): void {
  const { entries, problem } = readKeyFile();
  if (problem) throw new Error(problem);
  if (value === null) delete entries[name];
  else entries[name] = keyValue.parse(value);

  const path = keyFilePath();
  // Only the server writes this file, and synchronously, so a leftover is from a crash.
  const partial = `${path}.partial`;
  rmSync(partial, { force: true });
  try {
    writeFileSync(partial, `${JSON.stringify(entries, null, 2)}\n`, { mode: 0o600, flag: 'wx', flush: true });
    renameSync(partial, path);
  } catch (err) {
    rmSync(partial, { force: true });
    throw err;
  }
}
