import { api } from './client';

export interface AppSettings {
  appVersion: string;
  pillar3aAnnualLimit: number;
  baseCurrency: string;
  features: {
    zerionEnabled: boolean;
    finnhubEnabled: boolean;
    ollamaEnabled: boolean;
    aiProvider: 'ollama' | 'openai-compatible';
    aiEnabled: boolean;
    aiModel: string | null;
    aiModelListed: boolean;
  };
}

export interface ApiKey {
  name: string;
  label: string;
  note: string;
  source: 'environment' | 'app' | null;
}

export interface ApiKeyStatus {
  /** Why no key can be changed right now, or null. */
  blocked: string | null;
  keys: ApiKey[];
}

export interface SaxoStatus {
  configured: boolean;
  connected: boolean;
  refreshTokenExpired: boolean;
}

export interface ExchangeRate {
  id: number;
  date: string;
  baseCurrency: string;
  targetCurrency: string;
  rate: number;
}

export async function fetchSettings(): Promise<AppSettings> {
  const res = await api.get<{ success: boolean; data: AppSettings }>('/settings');
  return res.data.data;
}

export async function fetchApiKeys(): Promise<ApiKeyStatus> {
  const res = await api.get<{ success: boolean; data: ApiKeyStatus }>('/settings/keys');
  return res.data.data;
}

export async function saveApiKey(name: string, value: string): Promise<void> {
  await api.put(`/settings/keys/${name}`, { value });
}

export async function removeApiKey(name: string): Promise<void> {
  await api.delete(`/settings/keys/${name}`);
}

export async function fetchSaxoStatus(): Promise<SaxoStatus> {
  const res = await api.get<{ success: boolean; data: SaxoStatus }>('/saxo/status');
  return res.data.data;
}

export async function fetchFxRates(): Promise<ExchangeRate[]> {
  const res = await api.get<{ success: boolean; data: ExchangeRate[] }>('/settings/rates');
  return res.data.data;
}
