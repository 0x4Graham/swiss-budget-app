import { api } from './client';

export interface DataQualityResult {
  score: number;
  transactionCount: number;
  issueCount: number;
  uncategorizedCount: number;
  missingChfCount: number;
  unlinkedCount: number;
  duplicateCount: number;
  accountCount: number;
  accountsMissingBalance: number;
  stalePriceCount: number;
  latestImports: Array<{
    id: number;
    batchId: string;
    source: string;
    fileName: string;
    transactionCount: number | null;
    duplicateCount: number | null;
    status: string | null;
    createdAt: string | null;
  }>;
  stalePrices: Array<{
    id: number;
    ticker: string;
    currentPrice: number | null;
    fetchedAt: string;
  }>;
}

export interface SourceFreshness {
  group: string;
  source: string;
  lastUpdated: string | null;
  ageDays: number | null;
  expectedEveryDays: number;
  status: 'ok' | 'stale' | 'missing';
  hint: string;
}

export async function fetchSourceFreshness(): Promise<SourceFreshness[]> {
  const { data } = await api.get('/data-quality/freshness');
  return data.data;
}

export async function fetchDataQuality(): Promise<DataQualityResult> {
  const { data } = await api.get('/data-quality');
  return data.data;
}
