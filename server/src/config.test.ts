import { afterEach, describe, expect, it } from 'vitest';
import { config, configProblems } from './config.js';

const saved = { ...process.env };
afterEach(() => {
  process.env = { ...saved };
});

describe('config', () => {
  it('applies defaults that match historical behaviour', () => {
    delete process.env.PORT;
    const c = config();
    expect(c.PORT).toBe(3001);
    expect(c.OLLAMA_MODEL).toBe('gemma4:e4b');
  });

  it('coerces numbers and booleans', () => {
    process.env.PORT = '4000';
    process.env.OLLAMA_ALLOW_REMOTE = 'true';
    const c = config();
    expect(c.PORT).toBe(4000);
    expect(c.OLLAMA_ALLOW_REMOTE).toBe(true);
  });

  it('falls back to the default for one invalid value and reports it', () => {
    process.env.PORT = 'not-a-port';
    process.env.OLLAMA_MODEL = 'test-model';
    expect(config().PORT).toBe(3001);
    expect(config().OLLAMA_MODEL).toBe('test-model');
    expect(configProblems().some((p) => p.startsWith('PORT:'))).toBe(true);
  });

  it('accepts a blank Ollama URL as disabled', () => {
    process.env.OLLAMA_URL = '  ';
    expect(config().OLLAMA_URL).toBeUndefined();
    expect(configProblems().some((p) => p.includes('OLLAMA_URL'))).toBe(false);
  });

  it('reports an invalid Ollama URL without logging its value', () => {
    process.env.OLLAMA_URL = 'invalid-url/secret-marker';
    expect(config().OLLAMA_URL).toBeUndefined();
    const problems = configProblems();
    expect(problems.some((p) => p.startsWith('OLLAMA_URL:'))).toBe(true);
    expect(problems.join('\n')).not.toContain('secret-marker');
  });

  it('flags missing auth in production', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.AUTH_USERNAME;
    delete process.env.AUTH_DISABLED;
    expect(configProblems().some((p) => p.includes('AUTH_USERNAME'))).toBe(true);
  });
});
