import axios from 'axios';
import { logger } from '../utils/logger.js';
import { config } from '../config.js';

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', 'host.docker.internal']);
// Node's global agents can use environment proxies independently of Axios.
const DIRECT = { proxy: false, httpAgent: false, httpsAgent: false, maxRedirects: 0 } as const;
const TIMEOUT_MS = 90_000;

interface OllamaChatResponse {
  message: { role: string; content: string };
  done: boolean;
}

function endpoint() {
  const { OLLAMA_URL, OLLAMA_MODEL, OLLAMA_ALLOW_REMOTE } = config();
  if (!OLLAMA_URL) return null;
  const url = new URL(OLLAMA_URL);
  const local = LOCAL_HOSTS.has(url.hostname);
  if (!local && !OLLAMA_ALLOW_REMOTE) {
    logger.warn({ host: url.hostname }, 'Skipping Ollama request because remote endpoints are disabled');
    return null;
  }
  return {
    model: OLLAMA_MODEL,
    host: url.hostname,
    request: { baseURL: url.href, ...(local ? DIRECT : {}) },
  };
}

export function isEnabled(): boolean {
  return endpoint() !== null;
}

type ChatOptions = { temperature?: number; maxTokens?: number };

export function generate(prompt: string, options?: ChatOptions): Promise<string | null> {
  return chat([{ role: 'user', content: prompt }], options);
}

/** Return null so callers can fall back to rules when Ollama is disabled or unavailable. */
export async function chat(
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>,
  options?: ChatOptions,
): Promise<string | null> {
  const target = endpoint();
  if (!target) return null;

  try {
    const { data } = await axios.post<OllamaChatResponse>(
      '/api/chat',
      {
        model: target.model,
        messages,
        stream: false,
        think: false,
        options: {
          temperature: options?.temperature ?? 0.3,
          num_predict: options?.maxTokens ?? 1024,
        },
      },
      { ...target.request, timeout: TIMEOUT_MS },
    );

    return data.message?.content?.trim() || null;
  } catch (err) {
    const status = axios.isAxiosError(err) ? err.response?.status : undefined;
    logger.warn({ host: target.host, status }, 'Ollama chat request failed');
    return null;
  }
}

/** Check if Ollama is reachable and the configured model is available. */
export async function isAvailable(): Promise<boolean> {
  const target = endpoint();
  if (!target) return false;

  try {
    const { data } = await axios.get('/api/tags', { ...target.request, timeout: 5000 });
    const models = data?.models ?? [];
    return models.some((m: { name: string }) => m.name === target.model || m.name === `${target.model}:latest`);
  } catch {
    return false;
  }
}
