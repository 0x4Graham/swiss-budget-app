import axios from 'axios';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { logger } from '../utils/logger.js';
import { chat, generate, isAvailable, isEnabled } from './ollama.service.js';

const marker = 'private-test-marker';
const messages = [{ role: 'user' as const, content: 'Test' }];

beforeEach(() => {
  vi.stubEnv('OLLAMA_ALLOW_REMOTE', 'false');
  vi.stubEnv('OLLAMA_MODEL', 'test-model');
  vi.spyOn(axios, 'get').mockResolvedValue({ data: { models: [{ name: 'test-model:latest' }] } });
  vi.spyOn(axios, 'post').mockResolvedValue({ data: { message: { content: 'OK' } } });
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('Ollama', () => {
  it.each([undefined, '', 'not-a-url', 'https://remote.invalid'])('makes no requests when disabled (%s)', async (url) => {
    vi.stubEnv('OLLAMA_URL', url);
    expect(await generate('Test')).toBeNull();
    expect(await chat(messages)).toBeNull();
    expect(await isAvailable()).toBe(false);
    expect(isEnabled()).toBe(false);
    expect(axios.get).not.toHaveBeenCalled();
    expect(axios.post).not.toHaveBeenCalled();
  });

  it.each(['localhost', '127.0.0.1', '[::1]', 'host.docker.internal'])('keeps requests to %s local', async (host) => {
    const baseURL = `http://${host}:11434/`;
    vi.stubEnv('OLLAMA_URL', baseURL);
    expect(isEnabled()).toBe(true);
    expect(await isAvailable()).toBe(true);
    expect(await generate('Test')).toBe('OK');
    expect(await chat(messages)).toBe('OK');

    const direct = expect.objectContaining({ baseURL, proxy: false, httpAgent: false, httpsAgent: false, maxRedirects: 0 });
    expect(axios.get).toHaveBeenCalledWith('/api/tags', direct);
    expect(axios.post).toHaveBeenCalledTimes(2);
    for (const [, body, config] of vi.mocked(axios.post).mock.calls) {
      expect(body).toMatchObject({ model: 'test-model', messages });
      expect(config).toEqual(direct);
    }
  });

  it('only uses a remote model after explicit opt-in and keeps URLs out of warnings', async () => {
    const warn = vi.spyOn(logger, 'warn');
    vi.stubEnv('OLLAMA_URL', `https://remote.invalid/${marker}`);
    expect(await generate('Test')).toBeNull();
    expect(axios.post).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalled();
    vi.stubEnv('OLLAMA_ALLOW_REMOTE', 'true');
    expect(isEnabled()).toBe(true);
    expect(await generate('Test')).toBe('OK');
    vi.mocked(axios.post).mockRejectedValueOnce(new Error(`Request failed for ${process.env.OLLAMA_URL}`));
    expect(await generate('Test')).toBeNull();
    expect(JSON.stringify(warn.mock.calls)).not.toContain(marker);
  });
});
