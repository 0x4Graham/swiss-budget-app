/**
 * Loads the property / mortgage / pillar 3a figures used by the seed scripts.
 *
 * The real numbers live in `server/config/property.local.json`, which is
 * gitignored — they are personal financial data and must never be committed.
 * `server/config/property.example.json` is the committed template.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export interface TrancheConfig {
  tranche: number;
  principal: number;
  /** For SARON tranches this is the MARGIN only, not the all-in rate. */
  interestRate: number;
  /** SARON only — margin + estimated reference rate, used for monthly interest. */
  estimatedFullRate?: number;
  rateType: 'fixed' | 'saron';
  startDate: string;
  fixedRateEndDate: string | null;
  note?: string;
}

export interface Pillar3aAccountConfig {
  accountNumber: string;
  currentBalance: number;
  lastUpdated: string;
  annualContribution: number;
  ytdContribution: number;
  contributions: { date: string; amount: number; notes: string }[];
}

export interface PropertyConfig {
  propertyName: string;
  purchasePrice: number;
  currentMarketValue: number;
  ownershipShare: number;
  annualAmortization: number;
  tranches: TrancheConfig[];
  pillar3a: {
    provider: string;
    strategy: string;
    annualLimit: number;
    accounts: Pillar3aAccountConfig[];
  };
}

const CONFIG_URL = new URL('../../config/property.local.json', import.meta.url);

export function loadPropertyConfig(): PropertyConfig {
  const path = fileURLToPath(CONFIG_URL);
  let raw: string;
  try {
    raw = readFileSync(path, 'utf8');
  } catch {
    console.error(
      `Missing ${path}\n` +
        `Copy server/config/property.example.json to property.local.json and fill in your figures.\n` +
        `It is gitignored on purpose — these numbers must not be committed.`,
    );
    process.exit(1);
  }
  return JSON.parse(raw) as PropertyConfig;
}
