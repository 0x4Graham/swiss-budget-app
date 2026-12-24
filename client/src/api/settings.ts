import { api } from './client';

export interface AppSettings {
  appVersion: string;
  pillar3aAnnualLimit: number;
  baseCurrency: string;
  features: {
    zerionEnabled: boolean;
    finnhubEnabled: boolean;
    ollamaEnabled: boolean;
    aiProvider: 'ollama' | 'openai-compatible' | 'chatgpt';
    aiEnabled: boolean;
    aiModel: string | null;
    aiModelListed: boolean;
  };
}

export interface AiChoices {
  committeeProvider: 'anthropic' | 'chatgpt';
  chatGptModel: string;
  /** Set by the environment, so not changeable here */
  fixed: { committeeProvider: boolean; chatGptModel: boolean };
  /** By the committee or budget AI. Without it, the fields below are not looked up. */
  usesChatGpt: boolean;
  signedIn: boolean;
  models: { id: string; name: string }[];
  loginCommand: string;
}

export async function fetchAiChoices(): Promise<AiChoices> {
  const res = await api.get<{ success: boolean; data: AiChoices }>('/settings/ai');
  return res.data.data;
}

export async function saveAiChoices(choices: Partial<Pick<AiChoices, 'committeeProvider' | 'chatGptModel'>>): Promise<AiChoices> {
  const res = await api.put<{ success: boolean; data: AiChoices }>('/settings/ai', choices);
  return res.data.data;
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

export async function fetchFxRates(): Promise<ExchangeRate[]> {
  const res = await api.get<{ success: boolean; data: ExchangeRate[] }>('/settings/rates');
  return res.data.data;
}
