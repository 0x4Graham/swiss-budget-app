import { config, openToNetwork } from '../config.js';
import { db } from '../db/connection.js';
import { saxoClient } from '../external/saxo.client.js';
import { AppError } from '../middleware/error-handler.js';
import { logger } from '../utils/logger.js';
import {
  API_KEYS, API_KEY_NAMES, KEY_MAX_LENGTH,
  isSetByEnvironment, keyValue, readKeyFile, storedKeys, writeStoredKey, type ApiKeyName,
} from '../utils/key-store.js';

const OPEN_TO_NETWORK = 'Keys cannot be changed here while the server accepts other machines without a password. '
  + 'Set AUTH_USERNAME and AUTH_PASSWORD, or HOST=127.0.0.1, and restart.';

/** Which keys are set and where, never their values. */
export function apiKeyStatus() {
  const stored = storedKeys();
  return {
    /** Why no key can be changed right now, or null. */
    blocked: openToNetwork(config()) ? OPEN_TO_NETWORK : readKeyFile().problem,
    keys: API_KEY_NAMES.map((name) => ({
      name,
      ...API_KEYS[name],
      source: isSetByEnvironment(name) ? 'environment' as const : stored[name] ? 'app' as const : null,
    })),
  };
}

function changeKey(name: string, value: string | null): void {
  // Error messages leave out the name and value, in case a key was pasted in the wrong place.
  if (!Object.hasOwn(API_KEYS, name)) throw new AppError('UNKNOWN_KEY', 'This key cannot be set in the app.', 404);
  const key = name as ApiKeyName;
  if (isSetByEnvironment(key)) {
    throw new AppError('KEY_SET_BY_ENVIRONMENT', `${key} is set by the environment (.env or .env.docker). Change it there.`, 409);
  }
  if ((storedKeys()[key] ?? null) === value) return;

  // Undo the disconnect if the file cannot be written.
  db.transaction(() => {
    if (key === 'SAXO_APP_KEY' || key === 'SAXO_APP_SECRET') saxoClient.disconnect();
    writeStoredKey(key, value);
  });
  logger.info({ key }, value === null ? 'API key removed' : 'API key saved');
}

function guarded(change: () => void) {
  if (openToNetwork(config())) throw new AppError('OPEN_TO_NETWORK', OPEN_TO_NETWORK, 403);
  const { problem } = readKeyFile();
  if (problem) throw new AppError('KEY_FILE_UNUSABLE', problem, 409);
  change();
  return apiKeyStatus();
}

export function setApiKey(name: string, input: unknown) {
  return guarded(() => {
    const value = keyValue.safeParse(input);
    if (!value.success) {
      throw new AppError('INVALID_KEY', `A key has 1 to ${KEY_MAX_LENGTH} letters, digits or symbols, without spaces.`, 400);
    }
    changeKey(name, value.data);
  });
}

export function removeApiKey(name: string) {
  return guarded(() => changeKey(name, null));
}
